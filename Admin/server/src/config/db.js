const mongoose = require('mongoose');
const config = require('./env');

const connectDB = async () => {
  mongoose.set('strictQuery', false);

  mongoose.connection.on('error', (err) => {
    console.error('❌ MongoDB connection error:', err.message);
  });

  mongoose.connection.on('disconnected', () => {
    console.warn('⚠️  MongoDB disconnected');
  });

  mongoose.connection.on('reconnected', () => {
    console.log('✅ MongoDB reconnected');
  });

  console.log(`Attempting to connect to MongoDB at: ${config.mongoUri}`);

  const conn = await mongoose.connect(config.mongoUri, {
    serverSelectionTimeoutMS: 5000,
  });

  console.log(`✅ MongoDB Connected: ${conn.connection.host}`);
  console.log(`📊 Database: ${conn.connection.name}`);
  return conn;
};

const getDbStatus = () => {
  const states = {
    0: 'disconnected',
    1: 'connected',
    2: 'connecting',
    3: 'disconnecting',
  };
  const readyState = mongoose.connection.readyState;
  return {
    readyState,
    status: states[readyState] || 'unknown',
    connected: readyState === 1,
    name: mongoose.connection.name || 'nexora',
    host: mongoose.connection.host || '127.0.0.1',
  };
};

module.exports = { connectDB, getDbStatus };
