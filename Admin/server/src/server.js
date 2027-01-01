const fs = require('fs');
const path = require('path');
const http = require('http');
const mongoose = require('mongoose');
const config = require('./config/env');
const { connectDB } = require('./config/db');
const app = require('./app');
const initializeSockets = require('./sockets');
const radarService = require('./services/radar.service');
const { reconcileStaleCallsOnStartup, startCallSweeper, stopCallSweeper } = require('./services/callLifecycle.service');
const { startFieldOpsMonitor, stopFieldOpsMonitor } = require('./services/fieldOpsMonitor.service');
const { ensureInitialSetup } = require('./utils/seedAdmin');
const { getLocalIpv4, getCandidateIpv4List, getOrCreateServerId } = require('./utils/network');
const logger = require('./utils/logger');
const { logActivity } = require('./services/activity.service');

const server = http.createServer(app);
const io = initializeSockets(server);

const CONTROLLED_RESTART_CODE = 75;
const RUNTIME_INFO_PATH = path.resolve(__dirname, '../.nexora-runtime.json');
let isShuttingDown = false;
let dbRetryTimer = null;
let networkWatchTimer = null;
let lastAdvertisedIp = '';

function writeRuntimeInfo({ serverId, ip, port }) {
  try {
    const baseUrl = `http://${ip}:${port}`;
    fs.writeFileSync(
      RUNTIME_INFO_PATH,
      JSON.stringify(
        {
          service: 'NEXORA',
          serverId,
          ip,
          host: ip,
          port,
          apiUrl: baseUrl,
          socketUrl: baseUrl,
          updatedAt: new Date().toISOString(),
        },
        null,
        2
      ),
      'utf8'
    );
  } catch (err) {
    logger.warn(`Failed to write runtime info file: ${err.message}`);
  }
}

function removeRuntimeInfo() {
  try {
    if (fs.existsSync(RUNTIME_INFO_PATH)) {
      fs.unlinkSync(RUNTIME_INFO_PATH);
    }
  } catch {}
}

function listenWithPortFallback(preferredPort, host) {
  return new Promise((resolve, reject) => {
    const maxAttempts = 21; // preferredPort .. preferredPort + 20, then ephemeral 0
    let attempt = 0;

    const tryBind = () => {
      const candidatePort = attempt < maxAttempts ? preferredPort + attempt : 0;
      const onError = (err) => {
        server.removeListener('listening', onListening);
        if (err.code === 'EADDRINUSE' && attempt <= maxAttempts) {
          console.warn(`⚠️  Port ${candidatePort} is in use. Trying next available port...`);
          attempt += 1;
          tryBind();
          return;
        }
        reject(err);
      };
      const onListening = () => {
        server.removeListener('error', onError);
        const addr = server.address();
        const actualPort = typeof addr === 'object' && addr ? addr.port : candidatePort;
        resolve(actualPort);
      };
      server.once('error', onError);
      server.once('listening', onListening);
      server.listen(candidatePort, host);
    };

    tryBind();
  });
}

async function connectWithRetry() {
  try {
    await connectDB();
    await ensureInitialSetup();
    if (dbRetryTimer) {
      clearInterval(dbRetryTimer);
      dbRetryTimer = null;
    }
    return true;
  } catch (err) {
    console.error(`❌ MongoDB connection failed: ${err.message}`);
    console.warn('⚠️  Retrying MongoDB connection every 5 seconds... (/health will report degraded until connected)');
    if (!dbRetryTimer) {
      dbRetryTimer = setInterval(async () => {
        if (isShuttingDown) return;
        if (mongoose.connection.readyState === 1) {
          clearInterval(dbRetryTimer);
          dbRetryTimer = null;
          return;
        }
        try {
          await connectDB();
          await ensureInitialSetup();
          clearInterval(dbRetryTimer);
          dbRetryTimer = null;
        } catch (retryErr) {
          console.error(`❌ MongoDB retry failed: ${retryErr.message}`);
        }
      }, 5000);
    }
    return false;
  }
}

async function startServer() {
  await connectWithRetry();

  const preferredPort = config.port;
  const actualPort = await listenWithPortFallback(preferredPort, config.host);
  config.port = actualPort;

  server.on('error', (err) => {
    console.error('❌ HTTP server error:', err.message);
  });

  const lanIp = getLocalIpv4();
  const serverId = await getOrCreateServerId();
  lastAdvertisedIp = lanIp;
  writeRuntimeInfo({ serverId, ip: lanIp, port: actualPort });

  console.log('\n========================================');
  console.log('🚀 NEXORA Central Server Started');
  console.log('========================================');
  console.log(`🆔 Server:  ${serverId}`);
  console.log(`🌐 Local:   http://localhost:${actualPort}`);
  console.log(`📡 LAN:     http://${lanIp}:${actualPort}`);
  console.log(`🔌 Binding: ${config.host}:${actualPort}${actualPort !== preferredPort ? ` (fallback from ${preferredPort})` : ''}`);
  console.log(`🗄️  MongoDB: ${config.mongoUri}`);
  console.log('========================================\n');
  logger.info(`NEXORA server listening on ${config.host}:${actualPort} (LAN ${lanIp}, ID ${serverId})`);

  radarService.start();
  reconcileStaleCallsOnStartup();
  startCallSweeper(io);
  startFieldOpsMonitor(io);

  if (networkWatchTimer) clearInterval(networkWatchTimer);
  networkWatchTimer = setInterval(() => {
    const currentIp = getLocalIpv4();
    if (currentIp && currentIp !== lastAdvertisedIp) {
      const oldIp = lastAdvertisedIp;
      lastAdvertisedIp = currentIp;
      const baseUrl = `http://${currentIp}:${config.port}`;
      logger.info(`LAN IP changed: ${oldIp} -> ${currentIp}`);
      writeRuntimeInfo({ serverId, ip: currentIp, port: config.port });
      radarService.sendServerAnnounce('SERVER_ANNOUNCE');
      io.emit('server:network-changed', {
        ip: currentIp,
        port: config.port,
        url: baseUrl,
        apiUrl: baseUrl,
        socketUrl: baseUrl,
        serverId,
        candidateHosts: getCandidateIpv4List(),
      });
    }
  }, 5000);
  if (networkWatchTimer.unref) networkWatchTimer.unref();
  logActivity({
    category: 'server',
    action: 'SERVER_STARTED',
    description: `NEXORA central server started on ${config.host}:${actualPort} (LAN ${lanIp})`,
    status: 'success',
  });
}

async function shutdown(signal, exitCode = 0) {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.log(`\n🛑 Received ${signal}. Shutting down NEXORA server gracefully...`);

  if (dbRetryTimer) {
    clearInterval(dbRetryTimer);
    dbRetryTimer = null;
  }
  if (networkWatchTimer) {
    clearInterval(networkWatchTimer);
    networkWatchTimer = null;
  }

  radarService.stop();
  stopCallSweeper();
  stopFieldOpsMonitor();
  removeRuntimeInfo();

  const forceExitTimer = setTimeout(() => {
    console.warn('⚠️  Forcing process exit after shutdown timeout.');
    process.exit(exitCode);
  }, 4000);
  forceExitTimer.unref();

  try {
    await logActivity({
      category: 'server',
      action: 'SERVER_STOPPED',
      description: `NEXORA central server shutting down (${signal})`,
      status: 'info',
    });
    io.close();
    server.close(async () => {
      await mongoose.connection.close().catch(() => {});
      console.log('✅ Server closed cleanly.');
      process.exit(exitCode);
    });
  } catch (err) {
    console.error('Error during shutdown:', err.message);
    process.exit(exitCode);
  }
}

// Controlled restart handler triggered by authenticated admin endpoint
app.locals.requestControlledRestart = () => {
  shutdown('CONTROLLED_RESTART', CONTROLLED_RESTART_CODE);
};

process.on('SIGINT', () => shutdown('SIGINT', 0));
process.on('SIGTERM', () => shutdown('SIGTERM', 0));

process.on('uncaughtException', (err) => {
  logger.error(`Uncaught Exception: ${err.stack || err.message}`);
  process.exit(1);
});

process.on('unhandledRejection', (reason) => {
  logger.error(`Unhandled Rejection: ${reason instanceof Error ? reason.stack : String(reason)}`);
  process.exit(1);
});

startServer();
