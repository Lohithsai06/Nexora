const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const config = require('./config/env');
const { notFoundHandler, errorHandler } = require('./middleware/error.middleware');

const authRoutes = require('./routes/auth.routes');
const pairingRoutes = require('./routes/pairing.routes');
const devicesRoutes = require('./routes/devices.routes');
const usersRoutes = require('./routes/users.routes');
const groupsRoutes = require('./routes/groups.routes');
const messagesRoutes = require('./routes/messages.routes');
const filesRoutes = require('./routes/files.routes');
const callsRoutes = require('./routes/calls.routes');
const systemRoutes = require('./routes/system.routes');
const mobileRoutes = require('./routes/mobile.routes');
const operationsRoutes = require('./routes/operations.routes');
const locationsRoutes = require('./routes/locations.routes');
const emergenciesRoutes = require('./routes/emergencies.routes');
const checkinsRoutes = require('./routes/checkins.routes');
const mapsRoutes = require('./routes/maps.routes');

const app = express();

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      if (config.allowedOrigins.includes(origin)) return callback(null, true);
      if (/^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?$/.test(origin)) {
        return callback(null, true);
      }
      return callback(new Error('Not allowed by CORS'));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Range'],
    exposedHeaders: ['Content-Range', 'Accept-Ranges', 'Content-Length'],
  })
);

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// API routes
app.use('/api/auth', authRoutes);
app.use('/api/pairing', pairingRoutes);
app.use('/api/devices', devicesRoutes);
app.use('/api/users', usersRoutes);
app.use('/api/groups', groupsRoutes);
app.use('/api/messages', messagesRoutes);
app.use('/api/files', filesRoutes);
app.use('/api/calls', callsRoutes);
app.use('/api/mobile', mobileRoutes);
app.use('/api/operations', operationsRoutes);
app.use('/api/locations', locationsRoutes);
app.use('/api/emergencies', emergenciesRoutes);
app.use('/api/checkins', checkinsRoutes);
app.use('/api/maps', mapsRoutes);
app.use('/', systemRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
