const User = require('../models/User');
const Investment = require('../models/Investment');
const ReferralIncome = require('../models/ReferralIncome');
const ledgerService = require('./ledgerService');

const ACTIVE_INVESTMENT_STATUSES = ['confirmed', 'ACTIVE', 'CONFIRMED', 'active'];

// Resolved non-overlapping multi-level ROI-on-ROI commission tiers:
// Level 1: 5% (min 2 directs)
// Levels 2–5: 2% (min 4 directs)
// Levels 6–10: 1% (min 7 directs)
// Levels 11–25: 0.25% (min 12 directs)
// Level 26+ (25+): 0.125% (min 15 directs)
const REFERRAL_CONFIG = {
  tiers: [
    { level: 1, levelRange: [1, 1], rate: 0.05, rateLabel: '5%', minDirects: 2, label: 'Level 1' },
    { levelRange: [2, 5], rate: 0.02, rateLabel: '2%', minDirects: 4, label: 'Levels 2–5' },
    { levelRange: [6, 10], rate: 0.01, rateLabel: '1%', minDirects: 7, label: 'Levels 6–10' },
    { levelRange: [11, 25], rate: 0.0025, rateLabel: '0.25%', minDirects: 12, label: 'Levels 11–25' },
    { levelRange: [26, null], rate: 0.00125, rateLabel: '0.125%', minDirects: 15, label: 'Level 26+' }
  ]
};

/**
 * Returns applicable commission rate and eligibility rule for a given level
 */
function getTierRuleForLevel(level) {
  const lvl = Number(level);
  if (!lvl || lvl < 1) return null;
  for (const t of REFERRAL_CONFIG.tiers) {
    if (t.level === lvl) return t;
    if (t.levelRange) {
      const [start, end] = t.levelRange;
      if (lvl >= start && (end === null || end === undefined || lvl <= end)) {
        return t;
      }
    }
  }
  return null;
}

/**
 * Counts verified active direct referrals (active status + active investment/capital) for a user.
 */
async function getDirectsCount(referralCode) {
  if (!referralCode) return 0;
  const directs = await User.find({
    referredBy: referralCode,
    status: { $in: ['active', 'ACTIVE'] }
  }).select('_id activeInvestedAmount').lean();

  if (directs.length === 0) return 0;

  const directIds = directs.map(d => d._id);
  const activeInvUserIds = await Investment.distinct('userId', {
    userId: { $in: directIds },
    status: { $in: ACTIVE_INVESTMENT_STATUSES }
  });
  const activeSet = new Set(activeInvUserIds.map(id => String(id)));

  return directs.filter(d => Number(d.activeInvestedAmount || 0) > 0 || activeSet.has(String(d._id))).length;
}

/**
 * Checks whether an upline account is active and eligible to receive ROI-on-ROI commissions.
 */
async function isUserReferralEligible(upline) {
  if (!upline) return false;
  if (String(upline.status || 'active').toLowerCase() !== 'active') return false;
  if (Number(upline.activeInvestedAmount || 0) > 0 || upline.isReferralActivated) return true;
  const activeCount = await Investment.countDocuments({
    userId: upline._id,
    status: { $in: ACTIVE_INVESTMENT_STATUSES }
  });
  return activeCount > 0;
}

/**
 * Distributes multi-level ROI-on-ROI commissions to all eligible uplines across levels 1..26+ (unlimited depth with cycle guard)
 */
async function distributeRoiOnRoi(downlineUser, dailyRoiAmount, investmentId, cycleDate = null) {
  if (!downlineUser?.referredBy || dailyRoiAmount <= 0) return [];

  const distributed = [];
  const visitedUserIds = new Set([String(downlineUser._id)]);
  let currentSponsorCode = downlineUser.referredBy;
  let level = 1;

  while (currentSponsorCode) {
    const upline = await User.findOne({ referralCode: currentSponsorCode });
    if (!upline) break;

    const uplineIdStr = String(upline._id);
    if (visitedUserIds.has(uplineIdStr)) break; // Prevent cycles
    visitedUserIds.add(uplineIdStr);

    const rule = getTierRuleForLevel(level);
    if (rule && (await isUserReferralEligible(upline))) {
      const directsCount = await getDirectsCount(upline.referralCode);

      // Check minimum active direct referrals requirement
      if (directsCount >= rule.minDirects) {
        // Calculate ROI on ROI: percentage of the downline's daily ROI (preserve 2-decimal paise precision)
        const commissionAmount = Math.round(Number(dailyRoiAmount) * rule.rate * 100) / 100;

        if (commissionAmount > 0) {
          const pctLabel = Number((rule.rate * 100).toFixed(3));
          const idempotencyKey = cycleDate
            ? `ref_roi_${upline._id}_${investmentId}_L${level}_${cycleDate}`
            : null;

          const creditRes = await ledgerService.credit({
            userId: upline._id,
            walletType: 'referral',
            amount: commissionAmount,
            type: 'referral_bonus',
            referenceId: String(investmentId),
            description: `Referral income · Level ${level} (${pctLabel}%)`,
            subtitle: `ROI-on-ROI from ${downlineUser.name || 'Downline'} (Daily ROI ₹${dailyRoiAmount})`,
            idempotencyKey
          });

          if (!creditRes?.duplicate) {
            try {
              await ReferralIncome.create({
                sponsorId: upline._id,
                fromUserId: downlineUser._id,
                investmentId,
                level,
                roiBaseAmount: dailyRoiAmount,
                commissionRate: rule.rate,
                amountINR: commissionAmount,
                status: 'CREDITED'
              });
            } catch (riErr) {
              console.warn('[ReferralIncome Log Notice]:', riErr.message);
            }

            distributed.push({
              uplineId: upline._id,
              level,
              rate: rule.rate,
              amount: commissionAmount
            });
          }
        }
      }
    }

    currentSponsorCode = upline.referredBy;
    level++;
  }

  return distributed;
}

module.exports = {
  REFERRAL_CONFIG,
  ACTIVE_INVESTMENT_STATUSES,
  getTierRuleForLevel,
  getDirectsCount,
  isUserReferralEligible,
  distributeRoiOnRoi
};

