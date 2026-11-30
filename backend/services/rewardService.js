const mongoose = require('mongoose');
const Reward = require('../models/Reward');
const User = require('../models/User');
const Investment = require('../models/Investment');
const AuditLog = require('../models/AuditLog');
const MilestoneEvent = require('../models/MilestoneEvent');
const ledgerService = require('./ledgerService');

const MILESTONE_PLANS = [
  { cycle: 1, planKey: 'PLAN_A', target: 250000, bonus: 5000, rankName: 'Bronze Leader', label: '₹2,50,000', bonusLabel: '₹5,000' },
  { cycle: 2, planKey: 'PLAN_B', target: 500000, bonus: 11000, rankName: 'Silver Star', label: '₹5,00,000', bonusLabel: '₹11,000' },
  { cycle: 3, planKey: 'PLAN_C', target: 1000000, bonus: 20000, rankName: 'Gold Executive', label: '₹10,00,000', bonusLabel: '₹20,000' },
  { cycle: 4, planKey: 'PLAN_D', target: 2500000, bonus: 45000, rankName: 'Diamond Director', label: '₹25,00,000', bonusLabel: '₹45,000' },
  { cycle: 5, planKey: 'PLAN_E', target: 5000000, bonus: 100000, rankName: 'Crown Ambassador', label: '₹50,00,000', bonusLabel: '₹1,00,000' },
  {
    cycle: 6,
    planKey: 'PLAN_F',
    target: 10000000,
    bonus: 0,
    rankName: 'Royal Legend',
    label: '₹1,00,00,000',
    bonusLabel: '3% (calculation base to confirm)',
    pendingCalculationBase: true
  }
];

// Keep RANK_TARGETS alias for backward compatibility with adminController rank validation
const RANK_TARGETS = MILESTONE_PLANS;

const ACHIEVER_TRIPS = [
  { target: 500000, trip: 'Goa Trip' },
  { target: 1500000, trip: 'Andaman Trip' },
  { target: 3000000, trip: 'Thailand Trip' },
  { target: 5000000, trip: 'Dubai Trip' },
  { target: 10000000, trip: 'Europe Trip' }
];

const ACTIVE_INVESTMENT_STATUSES = ['confirmed', 'ACTIVE', 'CONFIRMED', 'active'];

function getMilestonePlanForCycle(cycleNumber) {
  const c = Math.max(1, Number(cycleNumber || 1));
  return MILESTONE_PLANS.find(p => p.cycle === c) || MILESTONE_PLANS[MILESTONE_PLANS.length - 1];
}

function getHighestEligibleRank(totalBusiness) {
  const volume = Number(totalBusiness || 0);
  let highest = null;
  for (const r of MILESTONE_PLANS) {
    if (volume >= r.target) highest = r;
  }
  return highest;
}

/**
 * Calculates personal confirmed investments, Level-1 direct volume,
 * and complete unlimited-depth referral network volume for reporting/traceability.
 */
async function getUserBusinessVolumes(userId, userReferralCode = null) {
  const rootUser = userReferralCode
    ? { _id: userId, referralCode: userReferralCode }
    : await User.findById(userId).select('_id referralCode').lean();

  if (!rootUser) {
    return { personalVolume: 0, directVolume: 0, networkVolume: 0, totalBusiness: 0, networkMemberCount: 0 };
  }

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

    const members = await User.find({ $or: orClauses }).select('_id referralCode').lean();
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

  return {
    personalVolume,
    directVolume,
    networkVolume,
    totalBusiness: personalVolume + networkVolume,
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
 * Atomically applies a confirmed referral investment to an upline user's active milestone cycle.
 * Uses MongoDB transaction + MilestoneEvent unique index { userId, investmentId } to guarantee:
 * - No duplicate processing of the same investment
 * - No carry-over of completed cycle investments into the next cycle
 * - Safe handling of excess amounts crossing a milestone boundary
 * - Atomic wallet credit & permanent Reward history
 */
async function applyInvestmentToUplineMilestone(uplineUserId, investment, investorId) {
  if (!investment || !ACTIVE_INVESTMENT_STATUSES.includes(investment.status)) {
    return { skipped: true, reason: 'NOT_CONFIRMED' };
  }
  const invAmount = Number(investment.amount || 0);
  if (invAmount <= 0) {
    return { skipped: true, reason: 'NON_POSITIVE_AMOUNT' };
  }

  const session = await mongoose.startSession();
  try {
    let outcome = null;
    await session.withTransaction(async () => {
      const upline = await User.findById(uplineUserId).session(session);
      if (!upline) {
        outcome = { skipped: true, reason: 'UPLINE_NOT_FOUND' };
        return;
      }

      const priorRewards = await Reward.find({
        userId: upline._id,
        type: 'rank_bonus'
      }).select('cycleNumber targetVolume rankName').session(session).lean();
      const completedTargets = new Set(priorRewards.map(r => Number(r.targetVolume || 0)).filter(Boolean));
      const completedCycles = new Set(priorRewards.map(r => Number(r.cycleNumber || 0)).filter(Boolean));

      let cycleNumber = Math.max(1, Number(upline.milestoneCycle || 1));
      let plan = getMilestonePlanForCycle(cycleNumber);

      // Ensure legacy or already-achieved milestones are never awarded a second time
      while (
        plan &&
        cycleNumber <= MILESTONE_PLANS.length &&
        (completedTargets.has(plan.target) || completedCycles.has(cycleNumber))
      ) {
        cycleNumber += 1;
        plan = getMilestonePlanForCycle(cycleNumber);
      }

      const existingEvent = await MilestoneEvent.findOne({
        userId: upline._id,
        investmentId: investment._id
      }).session(session).select('_id').lean();
      if (existingEvent) {
        outcome = { duplicate: true };
        return;
      }

      // Idempotency lock per (uplineUserId, investmentId) inside the transaction
      // If E11000 occurs under concurrency, let it abort the transaction and be caught outside
      await MilestoneEvent.create(
        [
          {
            userId: upline._id,
            investmentId: investment._id,
            investorId: investorId || investment.userId,
            amount: invAmount,
            cycleNumber,
            planKey: plan.planKey
          }
        ],
        { session }
      );

      let accumulated = Number(upline.milestoneAccumulated || 0) + invAmount;
      let sourceIds = Array.isArray(upline.milestoneSourceInvestmentIds)
        ? [...upline.milestoneSourceInvestmentIds]
        : [];
      sourceIds.push(investment._id);

      const completedMilestones = [];

      while (plan && accumulated >= plan.target) {
        const excess = Math.max(0, accumulated - plan.target);
        const bonusAmount = Number(plan.bonus || 0);
        let actualBonus = 0;
        let bonusTxId = null;

        if (bonusAmount > 0) {
          const rankTxType = `RANK_BONUS_${plan.planKey}`;
          const creditRes = await ledgerService.credit({
            userId: upline._id,
            walletType: 'income',
            amount: bonusAmount,
            type: rankTxType,
            referenceId: String(investment._id),
            description: `Rank Bonus · ${plan.rankName} (${plan.label})`,
            subtitle: `Cycle ${cycleNumber} Completed · Fresh Referral Business ₹${plan.target.toLocaleString('en-IN')}`,
            idempotencyKey: `rank_milestone_${upline._id}_C${cycleNumber}_${plan.planKey}`,
            session
          });

          if (creditRes?.cappedOut || Number(creditRes?.amountCredited ?? 0) <= 0) {
            await AuditLog.create(
              [
                {
                  performedBy: investorId || upline._id,
                  action: 'RANK_REWARD_BLOCKED_3X_CAP',
                  entityType: 'User',
                  entityId: upline._id,
                  details: {
                    userId: upline._id,
                    cycleNumber,
                    planKey: plan.planKey,
                    rankName: plan.rankName,
                    targetBusiness: plan.target,
                    blockedBonusAmount: bonusAmount,
                    incomeStatus: creditRes?.incomeStatus || 'MAX_LIMIT_REACHED'
                  }
                }
              ],
              { session }
            );
          } else {
            actualBonus = Number(creditRes.amountCredited);
            bonusTxId = creditRes?.transaction?._id || null;
          }
        }

        const rewardStatus = plan.pendingCalculationBase
          ? 'unlocked'
          : (actualBonus > 0 ? 'claimed' : 'unlocked');

        const [rewardRecord] = await Reward.create(
          [
            {
              userId: upline._id,
              type: 'rank_bonus',
              planKey: plan.planKey,
              cycleNumber,
              rewardName: plan.rankName,
              rankName: plan.rankName,
              targetVolume: plan.target,
              targetINR: plan.target,
              bonusAmount: actualBonus,
              bonusINR: actualBonus,
              bonusPercentage: plan.pendingCalculationBase ? 3 : null,
              bonusTransactionId: bonusTxId,
              sourceInvestmentIds: sourceIds,
              cycleConsumedAmount: plan.target,
              status: rewardStatus,
              achievedAt: new Date(),
              disbursedAt: actualBonus > 0 ? new Date() : null
            }
          ],
          { session }
        );

        await AuditLog.create(
          [
            {
              performedBy: investorId || upline._id,
              action: 'MILESTONE_COMPLETED',
              entityType: 'Reward',
              entityId: rewardRecord._id,
              details: {
                userId: upline._id,
                cycleNumber,
                planKey: plan.planKey,
                rankName: plan.rankName,
                targetBusiness: plan.target,
                bonusAmount: actualBonus,
                bonusTransactionId: bonusTxId,
                sourceInvestmentIds: sourceIds,
                excessCarriedForward: excess
              }
            }
          ],
          { session }
        );

        completedMilestones.push({
          cycleNumber,
          planKey: plan.planKey,
          rankName: plan.rankName,
          target: plan.target,
          bonusAmount: actualBonus,
          bonusTransactionId: bonusTxId,
          rewardId: rewardRecord._id
        });

        upline.lastAchievedMilestone = plan.rankName;
        upline.lastMilestoneCompletedAt = new Date();
        upline.rank = plan.rankName;
        upline.totalRankBonusEarned = Number(upline.totalRankBonusEarned || 0) + actualBonus;

        // Close current cycle and reset accumulated balance for the next cycle (carrying only unconsumed excess)
        cycleNumber += 1;
        accumulated = excess;
        sourceIds = excess > 0 ? [investment._id] : [];
        plan = getMilestonePlanForCycle(cycleNumber);
      }

      upline.milestoneCycle = cycleNumber;
      upline.milestoneAccumulated = accumulated;
      upline.milestoneSourceInvestmentIds = sourceIds;
      await upline.save({ session });

      outcome = {
        userId: upline._id,
        milestoneCycle: cycleNumber,
        milestoneAccumulated: accumulated,
        completedMilestones
      };
    });
    return outcome;
  } catch (err) {
    if (err && err.code === 11000) {
      return { duplicate: true };
    }
    throw err;
  } finally {
    await session.endSession();
  }
}

/**
 * Evaluates Achiever Trips + processes newly confirmed referral investment across uplines.
 */
async function evaluateAndAwardRewards(investorUser, approvedInvestment = null) {
  if (!investorUser) return null;

  const uplineUsers = await getUplineChain(investorUser._id);
  const uplineResults = [];

  if (approvedInvestment && ACTIVE_INVESTMENT_STATUSES.includes(approvedInvestment.status)) {
    for (const uplineUser of uplineUsers) {
      const res = await applyInvestmentToUplineMilestone(uplineUser._id, approvedInvestment, investorUser._id);
      if (res) uplineResults.push(res);
    }
  }

  // Evaluate 4-Month Achiever Trips (Direct Business) for investor & uplines
  const usersToCheckTrips = [investorUser, ...uplineUsers];
  for (const u of usersToCheckTrips) {
    const { directVolume } = await getUserBusinessVolumes(u._id, u.referralCode);
    const joinedDate = new Date(u.createdAt || Date.now());
    const isWithin4Months = (Date.now() - joinedDate.getTime()) <= (120 * 24 * 60 * 60 * 1000);
    if (isWithin4Months) {
      for (const t of ACHIEVER_TRIPS) {
        if (directVolume >= t.target) {
          const alreadyWon = await Reward.findOne({
            userId: u._id,
            type: 'achiever_trip',
            targetVolume: t.target
          }).select('_id').lean();
          if (!alreadyWon) {
            try {
              await Reward.create({
                userId: u._id,
                type: 'achiever_trip',
                cycleNumber: 1,
                rewardName: t.trip,
                targetVolume: t.target,
                status: 'claimed'
              });
            } catch (e) {
              if (!e || e.code !== 11000) throw e;
            }
          }
        }
      }
    }
  }

  return {
    uplineResults,
    awardedRank: uplineResults.flatMap(r => r.completedMilestones || []).slice(-1)[0] || null
  };
}

/**
 * Idempotent batch evaluator for scheduled rankJob:
 * processes any confirmed downline investments not yet recorded in MilestoneEvent.
 */
async function evaluateRankForUser(userDoc) {
  if (!userDoc) return null;
  const visited = new Set([String(userDoc._id)]);
  const downlineIds = [];
  let frontierIds = [userDoc._id];
  let frontierCodes = userDoc.referralCode ? [userDoc.referralCode] : [];

  while (frontierIds.length > 0 || frontierCodes.length > 0) {
    const orClauses = [];
    if (frontierCodes.length > 0) orClauses.push({ referredBy: { $in: frontierCodes } });
    if (frontierIds.length > 0) orClauses.push({ sponsorId: { $in: frontierIds } });
    if (orClauses.length === 0) break;

    const members = await User.find({ $or: orClauses }).select('_id referralCode').lean();
    const nextIds = [];
    const nextCodes = [];
    for (const m of members) {
      const idStr = String(m._id);
      if (visited.has(idStr)) continue;
      visited.add(idStr);
      downlineIds.push(m._id);
      nextIds.push(m._id);
      if (m.referralCode) nextCodes.push(m.referralCode);
    }
    frontierIds = nextIds;
    frontierCodes = nextCodes;
  }

  if (downlineIds.length === 0) {
    return { userId: userDoc._id, newlyAwarded: [] };
  }

  const confirmedInvs = await Investment.find({
    userId: { $in: downlineIds },
    status: { $in: ACTIVE_INVESTMENT_STATUSES }
  }).sort({ startDate: 1, createdAt: 1 }).lean();

  const newlyAwarded = [];
  for (const inv of confirmedInvs) {
    const res = await applyInvestmentToUplineMilestone(userDoc._id, inv, inv.userId);
    if (res?.completedMilestones?.length) {
      newlyAwarded.push(...res.completedMilestones);
    }
  }

  return { userId: userDoc._id, newlyAwarded };
}

module.exports = {
  MILESTONE_PLANS,
  RANK_TARGETS,
  ACHIEVER_TRIPS,
  ACTIVE_INVESTMENT_STATUSES,
  getMilestonePlanForCycle,
  getHighestEligibleRank,
  getUserBusinessVolumes,
  getUplineChain,
  applyInvestmentToUplineMilestone,
  evaluateRankForUser,
  evaluateAndAwardRewards
};
