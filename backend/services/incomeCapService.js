const Investment = require('../models/Investment');
const Transaction = require('../models/Transaction');
const User = require('../models/User');

const ACTIVE_INVESTMENT_STATUSES = ['confirmed', 'ACTIVE', 'CONFIRMED', 'active'];
const ELIGIBLE_INCOME_TYPES = [
  'roi_credit',
  'ROI',
  'referral_bonus',
  'REFERRAL',
  'rank_reward',
  'RANK_REWARD',
  'RANK_BONUS_PLAN_A',
  'RANK_BONUS_PLAN_B',
  'RANK_BONUS_PLAN_C',
  'RANK_BONUS_PLAN_D',
  'RANK_BONUS_PLAN_E',
  'RANK_BONUS_PLAN_F'
];

function roundCurrency(val) {
  return Math.round(Number(val || 0) * 100) / 100;
}

function isEligibleIncomeType(type) {
  return ELIGIBLE_INCOME_TYPES.includes(String(type || ''));
}

/**
 * Computes a user's 3X Maximum Income Cap summary directly from canonical DB records.
 * Never trusts frontend balances.
 */
async function getIncomeCapSummary(userId, session = null) {
  const userQuery = User.findById(userId).select('incomeStatus incomeStoppedAt incomeStopReason name email');
  if (session) userQuery.session(session);
  const user = await userQuery.lean();

  const invQuery = Investment.find({
    userId,
    status: { $in: ACTIVE_INVESTMENT_STATUSES }
  }).select('amount');
  if (session) invQuery.session(session);
  const activeInvs = await invQuery.lean();

  const totalInvestment = roundCurrency(
    activeInvs.reduce((sum, inv) => sum + Number(inv.amount || 0), 0)
  );
  const maxIncomeLimit = roundCurrency(totalInvestment * 3);

  const txQuery = Transaction.find({
    userId,
    entryType: 'credit',
    status: { $nin: ['reversed', 'failed', 'cancelled', 'rejected'] },
    type: { $in: ELIGIBLE_INCOME_TYPES }
  }).select('type amount');
  if (session) txQuery.session(session);
  const incomeTxns = await txQuery.lean();

  let dailyRoi = 0;
  let referralIncome = 0;
  let rankReward = 0;

  for (const tx of incomeTxns) {
    const amt = Number(tx.amount || 0);
    const t = String(tx.type || '').toLowerCase();
    if (t === 'roi_credit' || t === 'roi') dailyRoi += amt;
    else if (t === 'referral_bonus' || t === 'referral') referralIncome += amt;
    else if (t === 'rank_reward' || t.startsWith('rank_bonus')) rankReward += amt;
  }

  dailyRoi = roundCurrency(dailyRoi);
  referralIncome = roundCurrency(referralIncome);
  rankReward = roundCurrency(rankReward);

  const totalIncomeReceived = roundCurrency(dailyRoi + referralIncome + rankReward);
  const remainingIncome = Math.max(0, roundCurrency(maxIncomeLimit - totalIncomeReceived));
  const progressPercent = maxIncomeLimit > 0
    ? Math.min(100, Math.round((totalIncomeReceived / maxIncomeLimit) * 10000) / 100)
    : 0;

  let incomeStatus = 'ACTIVE';
  if (user?.incomeStatus === 'STOPPED') {
    incomeStatus = 'STOPPED';
  } else if (totalInvestment > 0 && remainingIncome <= 0) {
    incomeStatus = 'MAX_LIMIT_REACHED';
  } else if (totalInvestment <= 0) {
    incomeStatus = totalIncomeReceived > 0 ? 'MAX_LIMIT_REACHED' : 'ACTIVE';
  } else if (totalIncomeReceived >= maxIncomeLimit * 0.8) {
    incomeStatus = 'NEAR_LIMIT';
  }

  return {
    userId,
    totalInvestment,
    maxIncomeLimit,
    totalIncomeReceived,
    remainingIncome,
    progressPercent,
    incomeStatus,
    incomeStoppedAt: user?.incomeStoppedAt || null,
    incomeStopReason: user?.incomeStopReason || null,
    breakdown: {
      dailyRoi,
      referralIncome,
      rankReward
    }
  };
}

/**
 * Evaluates how much of `requestedAmount` can be credited under the 3X cap.
 */
async function calculateAllowedIncomeCredit(userId, requestedAmount, session = null) {
  const reqNum = roundCurrency(requestedAmount);
  const summary = await getIncomeCapSummary(userId, session);

  if (summary.incomeStatus === 'STOPPED') {
    return { allowedAmount: 0, cappedOut: true, isPartial: false, reason: 'STOPPED', newStatus: 'STOPPED', summary };
  }
  if (summary.remainingIncome <= 0 || reqNum <= 0) {
    const status = summary.totalInvestment > 0 ? 'MAX_LIMIT_REACHED' : summary.incomeStatus;
    return { allowedAmount: 0, cappedOut: true, isPartial: false, reason: 'MAX_LIMIT_REACHED', newStatus: status, summary };
  }

  const allowedAmount = Math.min(reqNum, summary.remainingIncome);
  const isPartial = allowedAmount < reqNum;
  const newTotalReceived = roundCurrency(summary.totalIncomeReceived + allowedAmount);
  const newRemaining = Math.max(0, roundCurrency(summary.maxIncomeLimit - newTotalReceived));

  let newStatus = 'ACTIVE';
  if (newRemaining <= 0) {
    newStatus = 'MAX_LIMIT_REACHED';
  } else if (newTotalReceived >= summary.maxIncomeLimit * 0.8) {
    newStatus = 'NEAR_LIMIT';
  }

  return {
    allowedAmount,
    cappedOut: allowedAmount <= 0,
    isPartial,
    reason: isPartial ? 'PARTIAL_3X_CAP' : 'OK',
    newStatus,
    summary
  };
}

/**
 * Persists the recalculated incomeStatus (and incomeStoppedAt) on User,
 * preserving manual STOPPED state unless cleared by admin.
 */
async function syncUserIncomeStatus(userId, session = null) {
  const summary = await getIncomeCapSummary(userId, session);
  if (summary.incomeStatus === 'STOPPED') {
    return summary;
  }

  const update = {
    incomeStatus: summary.incomeStatus,
    incomeStoppedAt: summary.incomeStatus === 'MAX_LIMIT_REACHED'
      ? (summary.incomeStoppedAt || new Date())
      : null
  };

  const q = User.findByIdAndUpdate(userId, { $set: update }, { new: true });
  if (session) q.session(session);
  await q;

  return summary;
}

module.exports = {
  ACTIVE_INVESTMENT_STATUSES,
  ELIGIBLE_INCOME_TYPES,
  isEligibleIncomeType,
  getIncomeCapSummary,
  calculateAllowedIncomeCredit,
  syncUserIncomeStatus
};
