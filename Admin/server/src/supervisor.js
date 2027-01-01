const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const SERVER_ENTRY = path.resolve(__dirname, 'server.js');
const WATCH_DIRS = [path.resolve(__dirname)];
const ENV_FILE = path.resolve(__dirname, '../.env');

const CONTROLLED_RESTART_CODE = 75;
const PORT_IN_USE_CODE = 78;
const MAX_RAPID_CRASHES = 5;
const CRASH_WINDOW_MS = 15000;

let child = null;
let intentionalShutdown = false;
let restartInProgress = false;
let debounceTimer = null;
const crashTimestamps = [];

function log(msg) {
  console.log(`[SUPERVISOR] ${msg}`);
}

function startChild() {
  if (intentionalShutdown) return;

  child = spawn(process.execPath, [SERVER_ENTRY], {
    stdio: 'inherit',
    env: {
      ...process.env,
      NEXORA_SUPERVISED: '1',
    },
  });

  child.on('exit', (code, signal) => {
    child = null;

    if (intentionalShutdown) {
      log('Child server stopped cleanly. Supervisor exiting.');
      process.exit(0);
    }

    if (restartInProgress) {
      restartInProgress = false;
      log('Restarting server...');
      startChild();
      return;
    }

    if (code === CONTROLLED_RESTART_CODE) {
      log('Controlled restart requested. Respawning server immediately...');
      startChild();
      return;
    }

    if (code === PORT_IN_USE_CODE) {
      console.error('❌ [SUPERVISOR] Port is already in use by another process. Exiting to prevent duplicate instances.');
      process.exit(1);
    }

    if (code === 0) {
      log('Server exited normally (code 0).');
      process.exit(0);
    }

    // Unexpected crash -> guard against tight crash loops
    const now = Date.now();
    crashTimestamps.push(now);
    while (crashTimestamps.length > 0 && now - crashTimestamps[0] > CRASH_WINDOW_MS) {
      crashTimestamps.shift();
    }

    if (crashTimestamps.length >= MAX_RAPID_CRASHES) {
      console.error(
        `❌ [SUPERVISOR] Server crashed ${MAX_RAPID_CRASHES} times within ${CRASH_WINDOW_MS / 1000}s. Stopping auto-restart to prevent a crash loop.`
      );
      process.exit(1);
    }

    const delayMs = Math.min(5000, crashTimestamps.length * 1500);
    console.warn(
      `⚠️  [SUPERVISOR] Server exited unexpectedly (code=${code}, signal=${signal}). Restarting in ${delayMs}ms...`
    );
    setTimeout(startChild, delayMs);
  });
}

function triggerFileChangeRestart(filename) {
  if (intentionalShutdown || !child) return;
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    log(`Detected change in ${filename || 'backend source'}. Restarting server...`);
    restartInProgress = true;
    child.kill('SIGTERM');
  }, 350);
}

function setupWatchers() {
  for (const dir of WATCH_DIRS) {
    try {
      fs.watch(dir, { recursive: true }, (_eventType, filename) => {
        if (!filename) return;
        if (filename.includes('supervisor.js')) return;
        if (!/\.(js|json)$/.test(filename)) return;
        triggerFileChangeRestart(filename);
      });
    } catch (err) {
      console.warn(`[SUPERVISOR] Watch warning for ${dir}: ${err.message}`);
    }
  }

  if (fs.existsSync(ENV_FILE)) {
    try {
      fs.watch(ENV_FILE, () => triggerFileChangeRestart('.env'));
    } catch {
      // ignore
    }
  }
}

function handleSupervisorSignal(signal) {
  if (intentionalShutdown) return;
  intentionalShutdown = true;
  log(`Received ${signal}. Shutting down server gracefully...`);
  if (child) {
    child.kill(signal);
    setTimeout(() => {
      if (child) {
        child.kill('SIGKILL');
      }
      process.exit(0);
    }, 6000);
  } else {
    process.exit(0);
  }
}

process.on('SIGINT', () => handleSupervisorSignal('SIGINT'));
process.on('SIGTERM', () => handleSupervisorSignal('SIGTERM'));

log('Starting NEXORA backend under supervisor (auto-restart on crash & file changes)...');
setupWatchers();
startChild();
