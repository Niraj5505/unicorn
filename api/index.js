import { createRequire } from 'module';
const require = createRequire(import.meta.url);

require('dotenv').config();
const app = require('../backend/app');
const { connectDB } = require('../backend/config/database');
const mongoose = require('mongoose');

export default async function handler(req, res) {
  // Always check real mongoose state — serverless functions may reuse
  // an already-connected connection from a warm instance, or need to
  // re-connect after a cold start / dropped connection.
  if (mongoose.connection.readyState !== 1) {
    try {
      await connectDB();
    } catch (err) {
      console.error('[Vercel API] MongoDB connection failed:', err.message);
      return res.status(503).json({
        success: false,
        message: 'Database connection failed. Please try again in a moment.'
      });
    }
  }

  return app(req, res);
}
