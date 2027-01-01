const bcrypt = require('bcryptjs');
const Admin = require('../models/Admin');
const ServerSettings = require('../models/ServerSettings');
const config = require('../config/env');

async function ensureInitialSetup() {
  try {
    const adminCount = await Admin.countDocuments();
    if (adminCount === 0) {
      const passwordHash = await bcrypt.hash(config.defaultAdmin.password, 12);
      await Admin.create({
        name: config.defaultAdmin.name,
        email: config.defaultAdmin.email,
        passwordHash,
        role: 'superadmin',
      });
      console.log(`🔐 Initial admin created: ${config.defaultAdmin.email}`);
    }

    const settings = await ServerSettings.findOne({ key: 'default' });
    if (!settings) {
      await ServerSettings.create({
        key: 'default',
        allowedOrigins: config.allowedOrigins,
        maxFileSizeMb: Math.round(config.maxFileSizeBytes / (1024 * 1024)),
      });
      console.log('⚙️  Default server settings initialized');
    }
  } catch (err) {
    console.error('Setup bootstrap error:', err.message);
  }
}

if (require.main === module) {
  const { connectDB } = require('../config/db');
  connectDB()
    .then(() => ensureInitialSetup())
    .then(() => process.exit(0))
    .catch(() => process.exit(1));
}

module.exports = { ensureInitialSetup };
