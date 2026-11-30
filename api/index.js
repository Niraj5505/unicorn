// api/index.js — Vercel Serverless Handler (CommonJS)
process.env.NODE_ENV = process.env.NODE_ENV || 'production';

const app = require('../backend/app');
const { connectDB } = require('../backend/config/database');
const mongoose = require('mongoose');

module.exports = async function handler(req, res) {
  if (!process.env.MONGODB_URI || !process.env.JWT_SECRET) {
    console.error('[Vercel Handler] Missing required environment variables (MONGODB_URI / JWT_SECRET).');
    return res.status(500).json({
      success: false,
      message: 'Server configuration error. Please contact support.'
    });
  }

  if (mongoose.connection.readyState !== 1) {
    try {
      await connectDB();
      let waited = 0;
      while (mongoose.connection.readyState !== 1 && waited < 5000) {
        await new Promise(r => setTimeout(r, 200));
        waited += 200;
      }
    } catch (err) {
      console.error('[Vercel Handler] DB connect failed:', err.message);
      return res.status(503).json({
        success: false,
        message: 'Service temporarily unavailable. Please try again.'
      });
    }
  }

  return new Promise((resolve) => {
    res.on('finish', resolve);
    res.on('close', resolve);
    app(req, res);
  });
};
