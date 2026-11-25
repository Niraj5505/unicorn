const User = require('../models/User');
const { evaluateAndAwardRewards } = require('../services/rewardService');

/**
 * Periodically evaluate all users for Rank Rewards
 */
async function runRankJob() {
  console.log(`[Rank Job] Starting Rank Reward evaluation at ${new Date().toISOString()}...`);
  const users = await User.find({ status: { $in: ['active', 'ACTIVE'] } });
  let rewardedCount = 0;

  for (const user of users) {
    try {
      const result = await evaluateAndAwardRewards(user);
      if (result?.awardedRank) {
        rewardedCount++;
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

