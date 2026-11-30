const User = require('../models/User');
const Investment = require('../models/Investment');
const ReferralIncome = require('../models/ReferralIncome');
const PlatformSettings = require('../models/PlatformSettings');
const ledgerService = require('./ledgerService');

const ACTIVE_INVESTMENT_STATUSES = ['confirmed', 'ACTIVE', 'CONFIRMED', 'active'];

// ============================================================================
// OVERLAPPING BOUNDARY STRATEGY (1-LINE CONFIG TOGGLE)
// Source doc lists overlapping bounds: Level 1 (5%), 2–5 (2%), 5–10 (1%), 10–25 (0.25%), 25+ (0.125%).
// Switch between:
//   'LOWER_TIER_WINS'  => Option A: 1, 2–5, 6–10, 11–25, 26+
//   'HIGHER_TIER_WINS' => Option B: 1, 2–4, 5–9, 10–24, 25+
// ============================================================================
const BOUNDARY_STRATEGY = 'LOWER_TIER_WINS';

const isLowerTierWins = BOUNDARY_STRATEGY === 'LOWER_TIER_WINS';

const REFERRAL_CONFIG = {
  boundaryStrategy: BOUNDARY_STRATEGY,
  tiers: [
    {
      level: 1,
      levelRange: [1, 1],
      rate: 0.05,
      ratePpm: 50000,
      rateLabel: '5%',
      minDirects: 2,
      label: 'Level 1'
    },
    {
      // TODO: BUSINESS DECISION REQUIRED — Level 5 overlaps between 2–5 (2%, min 4) and 5–10 (1%, min 7).
      levelRange: isLowerTierWins ? [2, 5] : [2, 4],
      rate: 0.02,
      ratePpm: 20000,
      rateLabel: '2%',
      minDirects: 4,
      label: isLowerTierWins ? 'Levels 2–5' : 'Levels 2–4'
    },
    {
      // TODO: BUSINESS DECISION REQUIRED — Level 10 overlaps between 5–10 (1%, min 7) and 10–25 (0.25%, min 12).
      levelRange: isLowerTierWins ? [6, 10] : [5, 9],
      rate: 0.01,
      ratePpm: 10000,
      rateLabel: '1%',
      minDirects: 7,
      label: isLowerTierWins ? 'Levels 6–10' : 'Levels 5–9'
    },
    {
      // TODO: BUSINESS DECISION REQUIRED — Level 25 overlaps between 10–25 (0.25%, min 12) and 25+ (0.125%, min 15).
      levelRange: isLowerTierWins ? [11, 25] : [10, 24],
      rate: 0.0025,
      ratePpm: 2500,
      rateLabel: '0.25%',
      minDirects: 12,
      label: isLowerTierWins ? 'Levels 11–25' : 'Levels 10–24'
    },
    {
      levelRange: isLowerTierWins ? [26, null] : [25, null],
      rate: 0.00125,
      ratePpm: 1250,
      rateLabel: '0.125%',
      minDirects: 15,
      label: isLowerTierWins ? 'Level 26+' : 'Level 25+'
    }
  ]
};

/**
 * Calculates ROI-on-ROI commission in integer paise using Math.floor to avoid floating-point drift.
 */
function calculateCommissionPaise(dailyRoiAmount, rule) {
  if (!rule || Number(dailyRoiAmount) <= 0) return 0;
  const roiPaise = Math.floor(Number(dailyRoiAmount) * 100);
  if (roiPaise <= 0) return 0;
  const ratePpm = rule.ratePpm || Math.round(rule.rate * 1_000_000);
  return Math.floor((roiPaise * ratePpm) / 1_000_000);
}

/**
 * Returns applicable commission rate and eligibility rule for a given level
 */
function getTierRuleForLevel(level, customTiers = null) {
  const lvl = Number(level);
  if (!lvl || lvl < 1) return null;
  const tiers = (Array.isArray(customTiers) && customTiers.length > 0)
    ? customTiers.map(t => ({
        level: t.level,
        levelRange: t.levelRange || (t.startLevel ? [t.startLevel, t.endLevel ?? null] : null),
        rate: Number(t.rate),
        ratePpm: t.ratePpm || Math.round(Number(t.rate) * 1_000_000),
        minDirects: Number(t.minDirects || 0),
        label: t.label || t.description || ''
      }))
    : REFERRAL_CONFIG.tiers;
  for (const t of tiers) {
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

  let configuredTiers = null;
  try {
    const settings = await PlatformSettings.findOne({ isCurrent: true }).select('referralLevelConfig').lean();
    if (settings?.referralLevelConfig?.length > 0) {
      configuredTiers = settings.referralLevelConfig;
    }
  } catch (e) {
    // Fallback to REFERRAL_CONFIG.tiers
  }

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

    const rule = getTierRuleForLevel(level, configuredTiers);
    if (rule && (await isUserReferralEligible(upline))) {
      const directsCount = await getDirectsCount(upline.referralCode);

      // Qualification gate: do not pay if the upline doesn't have the required minimum directs
      if (directsCount >= rule.minDirects) {
        // Calculate ROI on ROI in integer paise using Math.floor to avoid floating-point issues
        const commissionPaise = calculateCommissionPaise(dailyRoiAmount, rule);
        const commissionAmount = commissionPaise / 100;

        if (commissionPaise > 0) {
          const pctLabel = Number((rule.rate * 100).toFixed(3));
          const idempotencyKey = cycleDate
            ? `ref_roi_${upline._id}_${investmentId}_L${level}_${cycleDate}`
            : null;

          const creditRes = await ledgerService.credit({
            userId: upline._id,
            walletType: 'income',
            amount: commissionAmount,
            type: 'referral_bonus',
            referenceId: String(investmentId),
            description: `Referral income · Level ${level} (${pctLabel}%)`,
            subtitle: `ROI-on-ROI from ${downlineUser.name || 'Downline'} (Daily ROI ₹${dailyRoiAmount})`,
            idempotencyKey
          });

          if (!creditRes?.duplicate && !creditRes?.cappedOut && Number(creditRes?.amountCredited ?? commissionAmount) > 0) {
            const actualComm = Number(creditRes?.amountCredited ?? commissionAmount);
            try {
              await ReferralIncome.create({
                sponsorId: upline._id,
                fromUserId: downlineUser._id,
                investmentId,
                level,
                roiBaseAmount: dailyRoiAmount,
                commissionRate: rule.rate,
                amountINR: actualComm,
                status: 'CREDITED'
              });
            } catch (riErr) {
              console.warn('[ReferralIncome Log Notice]:', riErr.message);
            }

            distributed.push({
              uplineId: upline._id,
              level,
              rate: rule.rate,
              amount: actualComm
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
  BOUNDARY_STRATEGY,
  ACTIVE_INVESTMENT_STATUSES,
  getTierRuleForLevel,
  calculateCommissionPaise,
  getDirectsCount,
  isUserReferralEligible,
  distributeRoiOnRoi
};

