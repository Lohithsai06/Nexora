const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret || jwtSecret.length < 16) {
  console.error('❌ FATAL: JWT_SECRET must be set in .env and be at least 16 characters long.');
  process.exit(1);
}

const config = {
  port: parseInt(process.env.PORT, 10) || 5000,
  host: process.env.HOST || '0.0.0.0',
  mongoUri: process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/nexora',
  nodeEnv: process.env.NODE_ENV || 'development',
  jwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  uploadDir: path.resolve(__dirname, '../../', process.env.UPLOAD_DIR || 'uploads'),
  logsDir: path.resolve(__dirname, '../../logs'),
  maxFileSizeBytes: (parseInt(process.env.MAX_FILE_SIZE_MB, 10) || 100) * 1024 * 1024,
  allowedOrigins: (process.env.ALLOWED_ORIGINS || 'http://localhost:3000,http://127.0.0.1:3000')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  radarUdpPort: parseInt(process.env.RADAR_UDP_PORT, 10) || 41234,
  defaultAdmin: {
    email: process.env.DEFAULT_ADMIN_EMAIL || 'admin@nexora.local',
    password: process.env.DEFAULT_ADMIN_PASSWORD || 'Admin@123',
    name: process.env.DEFAULT_ADMIN_NAME || 'Alex Morgan',
  },
};

module.exports = config;
