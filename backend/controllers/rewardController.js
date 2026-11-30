const Reward = require('../models/Reward');
const AchieverBonus = require('../models/AchieverBonus');
const ReferralIncome = require('../models/ReferralIncome');
const User = require('../models/User');
const {
  MILESTONE_PLANS,
  ACHIEVER_TRIPS,
  getMilestonePlanForCycle,
  getUserBusinessVolumes
} = require('../services/rewardService');

async function buildRankSummary(user) {
  const {
    personalVolume,
    directVolume,
    networkVolume,
    totalBusiness,
    networkMemberCount
  } = await getUserBusinessVolumes(user._id, user.referralCode);

  const rankRewards = await Reward.find({
    userId: user._id,
    type: 'rank_bonus'
  })
    .populate('sourceInvestmentIds', 'amount packageName userId createdAt')
    .populate('bonusTransactionId', '_id amount balanceBefore balanceAfter createdAt')
    .sort({ cycleNumber: -1, achievedAt: -1, createdAt: -1 })
    .lean();

  const milestoneCycle = Math.max(1, Number(user.milestoneCycle || 1));
  const cycleAccumulated = Number(user.milestoneAccumulated || 0);
  const activePlan = getMilestonePlanForCycle(milestoneCycle);

  const completedPlanKeys = new Set(rankRewards.map(r => r.planKey || r.rewardName));
  const totalRankRewardsEarned = rankRewards.reduce(
    (sum, r) => sum + Number(r.bonusAmount || r.bonusINR || 0),
    0
  );

  const ranks = MILESTONE_PLANS.map(p => {
    const isCompleted = completedPlanKeys.has(p.planKey) || completedPlanKeys.has(p.rankName) || p.cycle < milestoneCycle;
    const isActive = p.cycle === milestoneCycle;
    const progressPercent = isCompleted
      ? 100
      : isActive
      ? Math.min(100, Math.round((cycleAccumulated / p.target) * 100))
      : 0;

    return {
      cycle: p.cycle,
      planKey: p.planKey,
      target: p.target,
      rankName: p.rankName,
      label: p.label,
      bonus: p.bonus,
      bonusLabel: p.bonusLabel,
      pendingCalculationBase: Boolean(p.pendingCalculationBase),
      achieved: isCompleted,
      claimed: isCompleted,
      isActive,
      progressPercent
    };
  });

  return {
    personalBusiness: personalVolume,
    directBusiness: directVolume,
    networkBusiness: networkVolume,
    totalBusiness,
    networkMemberCount,
    milestoneCycle,
    activePlan,
    cycleAccumulated,
    lastAchievedMilestone: user.lastAchievedMilestone || null,
    lastMilestoneCompletedAt: user.lastMilestoneCompletedAt || null,
    currentRank: user.lastAchievedMilestone || user.rank || 'Starter UC Fincorp',
    hasAchievedRank: rankRewards.length > 0,
    nextRankTarget: activePlan ? activePlan.target : null,
    nextRankName: activePlan ? activePlan.rankName : null,
    nextRankBonusLabel: activePlan ? activePlan.bonusLabel : null,
    remainingBusiness: activePlan ? Math.max(0, activePlan.target - cycleAccumulated) : 0,
    totalRankRewardsEarned,
    ranks,
    history: rankRewards
  };
}

// 1. Get Rewards Status & Progress (Independent Milestone Cycles + Achiever Trips)
exports.getMyRewards = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id);
    const rankSummary = await buildRankSummary(user);
    const claimedRewards = await Reward.find({ userId: user._id }).sort({ createdAt: -1 }).lean();

    const wonTrips = claimedRewards
      .filter(r => r.type === 'achiever_trip')
      .map(r => r.rewardName);

    const joinedDate = new Date(user.createdAt || Date.now());
    const fourMonthsMs = 120 * 24 * 60 * 60 * 1000;
    const remainingDays = Math.max(0, Math.ceil((joinedDate.getTime() + fourMonthsMs - Date.now()) / (24 * 60 * 60 * 1000)));

    const tripsProgress = ACHIEVER_TRIPS.map(t => ({
      ...t,
      won: wonTrips.includes(t.trip),
      progressPercent: Math.min(100, Math.round((rankSummary.directBusiness / t.target) * 100)),
      remainingVolume: Math.max(0, t.target - rankSummary.directBusiness)
    }));

    res.json({
      success: true,
      ...rankSummary,
      directVolume: rankSummary.directBusiness,
      fourMonthsRemainingDays: remainingDays,
      rankProgress: rankSummary.ranks,
      tripsProgress,
      claimedRewards
    });
  } catch (error) {
    next(error);
  }
};

// 2. GET /api/rewards/rank
exports.getRankRewards = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id);
    const rankSummary = await buildRankSummary(user);
    res.json({
      success: true,
      data: rankSummary
    });
  } catch (error) {
    next(error);
  }
};

// 3. GET /api/rewards/achiever
exports.getAchieverRewards = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id);
    const { directVolume } = await getUserBusinessVolumes(user._id, user.referralCode);
    const achievers = await AchieverBonus.find({ userId: user._id });

    const joinedDate = new Date(user.createdAt || Date.now());
    const fourMonthsMs = 120 * 24 * 60 * 60 * 1000;
    const isWithinWindow = (Date.now() - joinedDate.getTime()) <= fourMonthsMs;
    const remainingDays = Math.max(0, Math.ceil((joinedDate.getTime() + fourMonthsMs - Date.now()) / (24 * 60 * 60 * 1000)));

    const trips = ACHIEVER_TRIPS.map(t => ({
      targetINR: t.target,
      rewardName: t.trip,
      isQualified: isWithinWindow && (directVolume >= t.target),
      progressPercent: Math.min(100, Math.round((directVolume / t.target) * 100))
    }));

    res.json({
      success: true,
      data: {
        directVolumeINR: directVolume,
        isWithinWindow,
        remainingDays,
        trips,
        history: achievers
      }
    });
  } catch (error) {
    next(error);
  }
};

// 4. GET /api/rewards/referral-income
exports.getReferralIncome = async (req, res, next) => {
  try {
    const incomes = await ReferralIncome.find({ sponsorId: req.user._id })
      .populate('fromUserId', 'name email referralCode')
      .sort({ date: -1 })
      .limit(100);

    const totalIncome = incomes.reduce((acc, curr) => acc + (curr.amountINR || 0), 0);

    res.json({
      success: true,
      data: {
        totalReferralIncomeINR: totalIncome,
        history: incomes
      }
    });
  } catch (error) {
    next(error);
  }
};
