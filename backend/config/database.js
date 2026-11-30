const mongoose = require('mongoose');
const dns = require('dns');
const path = require('path');
const fs = require('fs');

// Load .env files in local/CLI runs if MONGODB_URI is not already provided by host environment
if (!process.env.MONGODB_URI) {
  try {
    const dotenv = require('dotenv');
    const rootEnv = path.resolve(__dirname, '../../.env');
    const backendEnv = path.resolve(__dirname, '../.env');
    if (fs.existsSync(backendEnv)) dotenv.config({ path: backendEnv });
    if (fs.existsSync(rootEnv)) dotenv.config({ path: rootEnv });
  } catch (_) {}
}

// On Windows local dev only, set custom DNS if needed for SRV resolution
if (process.platform === 'win32') {
  try {
    dns.setServers(['8.8.8.8', '8.8.4.4', '1.1.1.1']);
  } catch (e) {}
}

let cachedPromise = null;

const connectDB = async (retryCount = 0) => {
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  if (cachedPromise) {
    return cachedPromise;
  }

  const mongoURI = process.env.MONGODB_URI;
  if (!mongoURI) {
    throw new Error('MONGODB_URI environment variable is not configured.');
  }

  cachedPromise = mongoose.connect(mongoURI, {
    serverSelectionTimeoutMS: 15000,
    connectTimeoutMS: 15000,
    socketTimeoutMS: 30000,
    maxPoolSize: 5
  }).then(conn => {
    console.log(`[Database] MongoDB Connected: ${conn.connection.host}/${conn.connection.name}`);
    return conn;
  }).catch(async err => {
    cachedPromise = null;
    console.error(`[Database] Connection Error: ${err.message}`);
    if (retryCount < 2) {
      await new Promise(r => setTimeout(r, 2000));
      return connectDB(retryCount + 1);
    }
    throw err;
  });

  return cachedPromise;
};

module.exports = {
  connectDB,
  isConnected: () => mongoose.connection.readyState === 1
};
