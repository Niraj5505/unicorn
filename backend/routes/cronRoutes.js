const express = require('express');
const crypto = require('crypto');
const router = express.Router();
const { runDailyRoiJob } = require('../jobs/roiJob');
const { runRankJob } = require('../jobs/rankJob');
const ApiError = require('../utils/ApiError');

function verifyCronSecret(req, res, next) {
  const expected = String(process.env.CRON_SECRET || '').trim();
  if (!expected) {
    return next(new ApiError(503, 'CRON_SECRET is not configured on the server.'));
  }

  const headerSecret = String(req.headers['x-cron-secret'] || '').trim();
  const authHeader = String(req.headers.authorization || '').trim();
  const bearerSecret = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const provided = headerSecret || bearerSecret;

  if (!provided) {
    return next(new ApiError(401, 'Missing cron authorization secret.'));
  }

  const expectedBuf = Buffer.from(expected, 'utf8');
  const providedBuf = Buffer.from(provided, 'utf8');
  if (expectedBuf.length !== providedBuf.length || !crypto.timingSafeEqual(expectedBuf, providedBuf)) {
    return next(new ApiError(403, 'Invalid cron authorization secret.'));
  }

  return next();
}

router.use(verifyCronSecret);

// Runs Daily 0.45% ROI + ROI-on-ROI Referral distribution (Mon–Fri, skips Sat/Sun)
router.all('/daily-roi', async (req, res, next) => {
  try {
    const result = await runDailyRoiJob();
    res.json({ success: true, job: 'daily-roi', timestamp: new Date().toISOString(), result });
  } catch (err) {
    next(err);
  }
});

// Runs Rank Milestone evaluation
router.all('/rank', async (req, res, next) => {
  try {
    const result = await runRankJob();
    res.json({ success: true, job: 'rank', timestamp: new Date().toISOString(), result });
  } catch (err) {
    next(err);
  }
});

// Runs both Daily ROI + Rank Milestone evaluation
router.all('/all', async (req, res, next) => {
  try {
    const roiResult = await runDailyRoiJob();
    const rankResult = await runRankJob();
    res.json({
      success: true,
      job: 'all',
      timestamp: new Date().toISOString(),
      roiResult,
      rankResult
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
