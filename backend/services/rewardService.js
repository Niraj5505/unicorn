const Reward = require('../models/Reward');
const User = require('../models/User');
const Investment = require('../models/Investment');
const AuditLog = require('../models/AuditLog');
const ledgerService = require('./ledgerService');

const RANK_TARGETS = [
  { target: 250000, bonus: 5000, rankName: 'Bronze Leader', label: '₹2,50,000', bonusLabel: '₹5,000' },
  { target: 500000, bonus: 11000, rankName: 'Silver Star', label: '₹5,00,000', bonusLabel: '₹11,000' },
  { target: 1000000, bonus: 20000, rankName: 'Gold Executive', label: '₹10,00,000', bonusLabel: '₹20,000' },
  { target: 2500000, bonus: 45000, rankName: 'Diamond Director', label: '₹25,00,000', bonusLabel: '₹45,000' },
  { target: 5000000, bonus: 100000, rankName: 'Crown Ambassador', label: '₹50,00,000', bonusLabel: '₹1,00,000' },
  {
    target: 10000000,
    bonus: 0,
    rankName: 'Royal Legend',
    label: '₹1,00,00,000',
    bonusLabel: '3% (calculation base to confirm)',
    pendingCalculationBase: true
  }
];

const ACHIEVER_TRIPS = [
  { target: 500000, trip: 'Goa Trip' },
  { target: 1500000, trip: 'Andaman Trip' },
  { target: 3000000, trip: 'Thailand Trip' },
  { target: 5000000, trip: 'Dubai Trip' },
  { target: 10000000, trip: 'Europe Trip' }
];

const ACTIVE_INVESTMENT_STATUSES = ['confirmed', 'ACTIVE', 'CONFIRMED', 'active'];

/**
 * Returns the highest rank milestone achieved for a given total business volume.
 */
function getHighestEligibleRank(totalBusiness) {
  const volume = Number(totalBusiness || 0);
  const sorted = [...RANK_TARGETS].sort((a, b) => a.target - b.target);
  let highest = null;
  for (const r of sorted) {
    if (volume >= r.target) {
      highest = r;
    }
  }
  return highest;
}

/**
 * Calculates personal confirmed investments, Level-1 direct volume,
 * and complete unlimited-depth referral network volume for a user.
 * Cycle-safe: each user and each confirmed investment is counted at most once.
 */
async function getUserBusinessVolumes(userId, userReferralCode = null) {
  const rootUser = userReferralCode
    ? { _id: userId, referralCode: userReferralCode }
    : await User.findById(userId).select('_id referralCode').lean();

  if (!rootUser) {
    return { personalVolume: 0, directVolume: 0, networkVolume: 0, totalBusiness: 0, networkMemberCount: 0 };
  }

  // 1. Personal confirmed investments
  const personalInvs = await Investment.find({
    userId: rootUser._id,
    status: { $in: ACTIVE_INVESTMENT_STATUSES }
  }).select('_id amount').lean();

  const seenInvIds = new Set();
  let personalVolume = 0;
  for (const inv of personalInvs) {
    const idStr = String(inv._id);
    if (seenInvIds.has(idStr)) continue;
    seenInvIds.add(idStr);
    personalVolume += Number(inv.amount || 0);
  }

  // 2. Complete referral network traversal (unlimited depth via BFS, cycle-safe)
  const visitedUserIds = new Set([String(rootUser._id)]);
  const level1Ids = [];
  const allDownlineIds = [];

  let frontierIds = [rootUser._id];
  let frontierCodes = rootUser.referralCode ? [rootUser.referralCode] : [];
  let depth = 1;

  while (frontierIds.length > 0 || frontierCodes.length > 0) {
    const orClauses = [];
    if (frontierCodes.length > 0) orClauses.push({ referredBy: { $in: frontierCodes } });
    if (frontierIds.length > 0) orClauses.push({ sponsorId: { $in: frontierIds } });
    if (orClauses.length === 0) break;

    const members = await User.find({ $or: orClauses })
      .select('_id referralCode')
      .lean();

    const nextIds = [];
    const nextCodes = [];

    for (const m of members) {
      const mIdStr = String(m._id);
      if (visitedUserIds.has(mIdStr)) continue;
      visitedUserIds.add(mIdStr);

      allDownlineIds.push(m._id);
      if (depth === 1) level1Ids.push(mIdStr);
      nextIds.push(m._id);
      if (m.referralCode) nextCodes.push(m.referralCode);
    }

    frontierIds = nextIds;
    frontierCodes = nextCodes;
    depth += 1;
  }

  // 3. Bulk-load all confirmed investments across the entire referral network
  let networkVolume = 0;
  let directVolume = 0;
  const level1Set = new Set(level1Ids);

  if (allDownlineIds.length > 0) {
    const downlineInvs = await Investment.find({
      userId: { $in: allDownlineIds },
      status: { $in: ACTIVE_INVESTMENT_STATUSES }
    }).select('_id userId amount').lean();

    for (const inv of downlineInvs) {
      const invIdStr = String(inv._id);
      if (seenInvIds.has(invIdStr)) continue;
      seenInvIds.add(invIdStr);
      const amt = Number(inv.amount || 0);
      networkVolume += amt;
      if (level1Set.has(String(inv.userId))) {
        directVolume += amt;
      }
    }
  }

  const totalBusiness = personalVolume + networkVolume;
  return {
    personalVolume,
    directVolume,
    networkVolume,
    totalBusiness,
    networkMemberCount: allDownlineIds.length
  };
}

/**
 * Walks up the complete upline referral chain (unlimited depth, cycle-safe).
 */
async function getUplineChain(userId) {
  const upline = [];
  const visited = new Set([String(userId)]);
  let current = await User.findById(userId).select('_id referredBy sponsorId').lean();

  while (current && (current.sponsorId || current.referredBy)) {
    let sponsor = null;
    if (current.sponsorId) {
      sponsor = await User.findById(current.sponsorId);
    }
    if (!sponsor && current.referredBy) {
      sponsor = await User.findOne({ referralCode: current.referredBy });
    }
    if (!sponsor) break;

    const sIdStr = String(sponsor._id);
    if (visited.has(sIdStr)) break;
    visited.add(sIdStr);

    upline.push(sponsor);
    current = sponsor;
  }

  return upline;
}

/**
 * Evaluates a single user's total business (Personal + Complete Network),
 * awards any newly achieved one-time rank rewards to the Income Wallet (referral),
 * and preserves Reward + Transaction + AuditLog records.
 */
async function evaluateRankForUser(userDoc, { referenceId = '', triggeredByUserId = null } = {}) {
  if (!userDoc) return null;

  const volumes = await getUserBusinessVolumes(userDoc._id, userDoc.referralCode);
  const { personalVolume, directVolume, networkVolume, totalBusiness } = volumes;

  const existingRankRewards = await Reward.find({
    userId: userDoc._id,
    type: 'rank_bonus'
  }).select('targetVolume targetINR').lean();

  const awardedTargets = new Set(
    existingRankRewards.map(r => Number(r.targetVolume || r.targetINR || 0))
  );

  const newlyAwarded = [];
  let highestAchieved = null;

  for (const rank of RANK_TARGETS) {
    if (totalBusiness < rank.target) continue;
    highestAchieved = rank;

    if (awardedTargets.has(rank.target)) continue;

    const bonusAmount = Number(rank.bonus || 0);
    if (bonusAmount > 0) {
      const creditRes = await ledgerService.credit({
        userId: userDoc._id,
        walletType: 'referral',
        amount: bonusAmount,
        type: 'rank_reward',
        referenceId: String(referenceId || rank.target),
        description: `Rank Reward Bonus · ${rank.rankName} (${rank.label})`,
        subtitle: `Total Business ₹${totalBusiness.toLocaleString('en-IN')} (Personal ₹${personalVolume.toLocaleString('en-IN')} + Network ₹${networkVolume.toLocaleString('en-IN')})`,
        idempotencyKey: `rank_reward_${userDoc._id}_${rank.target}`
      });

      if (creditRes?.duplicate) {
        awardedTargets.add(rank.target);
        continue;
      }

      if (creditRes?.cappedOut || Number(creditRes?.amountCredited ?? 0) <= 0) {
        await AuditLog.create({
          performedBy: triggeredByUserId || userDoc._id,
          action: 'RANK_REWARD_BLOCKED_3X_CAP',
          entityType: 'User',
          entityId: userDoc._id,
          details: {
            userId: userDoc._id,
            rankName: rank.rankName,
            targetBusiness: rank.target,
            blockedBonusAmount: bonusAmount,
            incomeStatus: creditRes?.incomeStatus || 'MAX_LIMIT_REACHED',
            reason: creditRes?.capReason || '3X_LIMIT'
          }
        });
        continue;
      }

      const actualBonus = Number(creditRes?.amountCredited ?? bonusAmount);

      let rewardRecord = null;
      try {
        rewardRecord = await Reward.create({
          userId: userDoc._id,
          type: 'rank_bonus',
          rewardName: rank.rankName,
          rankName: rank.rankName,
          targetVolume: rank.target,
          targetINR: rank.target,
          bonusAmount: actualBonus,
          bonusINR: actualBonus,
          status: 'claimed',
          disbursedAt: new Date()
        });
      } catch (rwErr) {
        if (rwErr && rwErr.code === 11000) {
          awardedTargets.add(rank.target);
          continue;
        }
        throw rwErr;
      }

      await AuditLog.create({
        performedBy: triggeredByUserId || userDoc._id,
        action: 'RANK_REWARD_CREDITED',
        entityType: 'Reward',
        entityId: rewardRecord._id,
        details: {
          userId: userDoc._id,
          rankName: rank.rankName,
          targetBusiness: rank.target,
          bonusAmount: actualBonus,
          requestedBonusAmount: bonusAmount,
          wallet: 'INCOME_REFERRAL',
          personalVolume,
          networkVolume,
          totalBusiness
        }
      });

      awardedTargets.add(rank.target);
      newlyAwarded.push({ ...rank, bonusAmount: actualBonus, rewardId: rewardRecord._id });
    } else if (rank.pendingCalculationBase) {
      let rewardRecord = null;
      try {
        rewardRecord = await Reward.create({
          userId: userDoc._id,
          type: 'rank_bonus',
          rewardName: rank.rankName,
          rankName: rank.rankName,
          targetVolume: rank.target,
          targetINR: rank.target,
          bonusAmount: 0,
          bonusINR: 0,
          bonusPercentage: 3,
          status: 'unlocked'
        });
      } catch (rwErr) {
        if (rwErr && rwErr.code === 11000) {
          awardedTargets.add(rank.target);
          continue;
        }
        throw rwErr;
      }

      await AuditLog.create({
        performedBy: triggeredByUserId || userDoc._id,
        action: 'RANK_MILESTONE_UNLOCKED',
        entityType: 'Reward',
        entityId: rewardRecord._id,
        details: {
          userId: userDoc._id,
          rankName: rank.rankName,
          targetBusiness: rank.target,
          note: '3% (calculation base to confirm)',
          personalVolume,
          networkVolume,
          totalBusiness
        }
      });

      awardedTargets.add(rank.target);
      newlyAwarded.push({ ...rank, bonusAmount: 0, rewardId: rewardRecord._id });
    }
  }

  // Evaluate 4-Month Achiever Trips (Direct Business)
  const joinedDate = new Date(userDoc.createdAt || Date.now());
  const isWithin4Months = (Date.now() - joinedDate.getTime()) <= (120 * 24 * 60 * 60 * 1000);
  if (isWithin4Months) {
    for (const t of ACHIEVER_TRIPS) {
      if (directVolume >= t.target) {
        const alreadyWon = await Reward.findOne({
          userId: userDoc._id,
          type: 'achiever_trip',
          targetVolume: t.target
        }).select('_id').lean();
        if (!alreadyWon) {
          await Reward.create({
            userId: userDoc._id,
            type: 'achiever_trip',
            rewardName: t.trip,
            targetVolume: t.target,
            status: 'claimed'
          });
        }
      }
    }
  }

  // Keep user's rank synced with highest achieved rank
  if (highestAchieved && userDoc.rank !== highestAchieved.rankName) {
    userDoc.rank = highestAchieved.rankName;
    await userDoc.save();
  }

  return {
    userId: userDoc._id,
    ...volumes,
    currentRank: highestAchieved ? highestAchieved.rankName : (userDoc.rank || 'Starter UC Fincorp'),
    newlyAwarded
  };
}

/**
 * Evaluates Rank Rewards & Achiever Trips for the investor AND every user
 * in their complete upline referral chain when an investment is confirmed.
 */
async function evaluateAndAwardRewards(investorUser, approvedInvestment = null) {
  if (!investorUser) return null;

  const refId = approvedInvestment?._id ? String(approvedInvestment._id) : '';
  const investorResult = await evaluateRankForUser(investorUser, {
    referenceId: refId,
    triggeredByUserId: investorUser._id
  });

  const uplineUsers = await getUplineChain(investorUser._id);
  const uplineResults = [];
  for (const uplineUser of uplineUsers) {
    const res = await evaluateRankForUser(uplineUser, {
      referenceId: refId,
      triggeredByUserId: investorUser._id
    });
    if (res) uplineResults.push(res);
  }

  return {
    investorResult,
    uplineResults,
    awardedRank: investorResult?.newlyAwarded?.[investorResult.newlyAwarded.length - 1] || null,
    totalBusiness: investorResult?.totalBusiness || 0,
    directVolume: investorResult?.directVolume || 0
  };
}

module.exports = {
  RANK_TARGETS,
  ACHIEVER_TRIPS,
  ACTIVE_INVESTMENT_STATUSES,
  getHighestEligibleRank,
  getUserBusinessVolumes,
  getUplineChain,
  evaluateRankForUser,
  evaluateAndAwardRewards
};
