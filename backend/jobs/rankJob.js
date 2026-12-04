const User = require('../models/User');
const { evaluateRankForUser } = require('../services/rewardService');

/**
 * Periodically evaluate all users for Rank Rewards without redundant upline traversals
 */
async function runRankJob() {
  console.log(`[Rank Job] Starting Rank Reward evaluation at ${new Date().toISOString()}...`);
  const [refCodes, sponsorIds] = await Promise.all([
    User.distinct('referredBy', { referredBy: { $ne: null } }),
    User.distinct('sponsorId', { sponsorId: { $ne: null } })
  ]);
  const users = await User.find({
    status: { $in: ['active', 'ACTIVE'] },
    $or: [
      { referralCode: { $in: refCodes } },
      { _id: { $in: sponsorIds } }
    ]
  });
  let rewardedCount = 0;

  for (const user of users) {
    try {
      const result = await evaluateRankForUser(user);
      if (result?.newlyAwarded?.length > 0) {
        rewardedCount += result.newlyAwarded.length;
      }
    } catch (err) {
      console.error(`[Rank Job] Error evaluating user ${user._id}:`, err.message);
    }
  }

  console.log(`[Rank Job] Completed. Awarded rank bonuses to ${rewardedCount} milestones.`);
  return { rewardedCount };
}

module.exports = {
  runRankJob
};
