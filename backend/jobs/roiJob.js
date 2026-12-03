const Investment = require('../models/Investment');
const User = require('../models/User');
const PlatformSettings = require('../models/PlatformSettings');
const ledgerService = require('../services/ledgerService');
const { distributeRoiOnRoi } = require('../services/referralService');

/**
 * Pure Mathematical ROI Calculation Functions
 * Confirmed Business Rules:
 * Daily ROI: 0.45% of eligible investment principal (Simple Interest, no compounding)
 * Monthly Calculation: 22 earning days (Daily ROI * 22)
 * Saturday: No ROI
 * Sunday: No ROI
 */
function calculateDailyRoi(principal, dailyRate = 0.0045) {
  const base = Math.round(Number(principal) || 0);
  const rateBps = Math.round(Number(dailyRate || 0.0045) * 10000);
  return Math.floor((base * rateBps) / 10000);
}

function calculateMonthlyRoi(principal, earningDays = 22) {
  return calculateDailyRoi(principal) * earningDays;
}

function toIstDateString(dateInput) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date(dateInput));
}

/**
 * Idempotent Daily 0.45% ROI Engine & Multi-Level Referral Distribution
 * Runs once per eligible earning day (Monday to Friday, IST Asia/Kolkata).
 * Strictly skips Saturdays and Sundays.
 * Supports configurable public holidays, investment durations, and idempotency.
 */
async function runDailyRoiJob(options = {}) {
  const refDate = options.targetDate ? new Date(options.targetDate) : new Date();
  const dateStr = toIstDateString(refDate);
  const today = new Date(`${dateStr}T00:00:00.000Z`);

  const dayOfWeek = today.getUTCDay(); // 0 = Sunday, 6 = Saturday
  const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;

  console.log(`[ROI Job] Running daily ROI cycle for ${dateStr} IST (Day ${dayOfWeek})...`);

  // 1. Load Centralized PlatformSettings
  let settings = null;
  try {
    settings = await PlatformSettings.findOne({ isCurrent: true }).lean();
  } catch (e) {
    // PlatformSettings fallback
  }

  const weekendPauseEnabled = settings?.weekendPauseEnabled !== false;

  // 2. Strict Weekend Pause Rule (No ROI on Saturday or Sunday)
  if (isWeekend && weekendPauseEnabled && !options.forceRun) {
    const dayName = dayOfWeek === 0 ? 'Sunday' : 'Saturday';
    console.log(`[ROI Job] Weekend pause active: ${dayName} - No ROI generated. Trading resumes Monday.`);
    return {
      processedCount: 0,
      totalRoiPaid: 0,
      paused: true,
      reason: `Weekend Pause: Saturday and Sunday earn no ROI.`
    };
  }

  // 3. Configurable Public Holidays Check
  const envHolidays = (process.env.PUBLIC_HOLIDAYS || '').split(',').map(s => s.trim()).filter(Boolean);

  const configuredHolidays = (settings && Array.isArray(settings.publicHolidays))
    ? settings.publicHolidays
    : envHolidays;

  if (configuredHolidays.includes(dateStr) && !options.forceRun) {
    console.log(`[ROI Job] Configured public holiday active for ${dateStr}. No ROI generated.`);
    return {
      processedCount: 0,
      totalRoiPaid: 0,
      paused: true,
      reason: `Public Holiday: ${dateStr}`
    };
  }

  // 4. Find all confirmed active and eligible investments
  const activeInvestments = await Investment.find({
    status: { $in: ['confirmed', 'ACTIVE', 'CONFIRMED', 'active'] },
    eligibilityStatus: { $ne: 'PAUSED' }
  });

  let totalRoiPaid = 0;
  let processedCount = 0;
  const processedInvestments = [];

  for (const inv of activeInvestments) {
    // Respect configured investment startDate (IST calendar date)
    if (inv.startDate) {
      const startStr = toIstDateString(inv.startDate);
      if (startStr > dateStr && !options.forceRun) {
        continue;
      }
    }

    // Eligibility & Duration validation
    const maxDuration = inv.durationDays || (settings ? settings.roiDurationDays : null);
    if (maxDuration && inv.daysCredited >= maxDuration) {
      inv.status = 'COMPLETED';
      inv.eligibilityStatus = 'COMPLETED';
      await inv.save();
      continue;
    }

    // Idempotency check: prevent duplicate daily ROI entries for the same IST calendar date
    if (inv.lastRoiCalculationDate) {
      const lastCalcStr = toIstDateString(inv.lastRoiCalculationDate);
      if (lastCalcStr === dateStr && !options.forceRun) {
        continue; // Already processed today
      }
    }

    const user = await User.findById(inv.userId);
    if (!user || user.status !== 'active') continue;

    // Daily ROI = Eligible Investment Principal * configured dailyRoiRate (default 0.45%, Simple ROI)
    const dailyRate = settings?.dailyRoiRate ?? inv.dailyRoiRate ?? 0.0045;
    const calculationBase = Math.round(Number(inv.amount));
    const calculatedAmount = calculateDailyRoi(calculationBase, dailyRate);

    if (calculatedAmount <= 0) continue;

    // 1. Auditable ledger credit to ROI Wallet (subject to centralized 3X Income Cap)
    const roiCreditRes = await ledgerService.credit({
      userId: user._id,
      walletType: 'income',
      amount: calculatedAmount,
      type: 'roi_credit',
      referenceId: String(inv._id),
      description: `Daily ROI (0.45%) · ${inv.packageName}`,
      subtitle: `Calculation Base: ₹${calculationBase.toLocaleString('en-IN')} (Day ${inv.daysCredited + 1})`
    });

    const actualRoiCredited = roiCreditRes?.cappedOut
      ? 0
      : Number(roiCreditRes?.amountCredited ?? calculatedAmount);

    // 2. Update Investment tracking
    inv.lastRoiCalculationDate = today;
    if (actualRoiCredited > 0) {
      inv.daysCredited += 1;
      inv.totalRoiEarned = (inv.totalRoiEarned || 0) + actualRoiCredited;
      inv.totalRoiCredited = (inv.totalRoiCredited || 0) + actualRoiCredited;
    }

    if (maxDuration && inv.daysCredited >= maxDuration) {
      inv.status = 'COMPLETED';
      inv.eligibilityStatus = 'COMPLETED';
    }

    await inv.save();

    if (actualRoiCredited > 0) {
      totalRoiPaid += actualRoiCredited;
      processedCount++;
      processedInvestments.push({
        investmentId: inv._id,
        userId: user._id,
        principal: calculationBase,
        dailyRoi: actualRoiCredited,
        day: inv.daysCredited
      });

      // 3. Referral commissions calculated from actual eligible ROI credited
      try {
        const distributed = await distributeRoiOnRoi(user, actualRoiCredited, inv._id, dateStr);
        if (Array.isArray(distributed) && distributed.length > 0) {
          const refSum = distributed.reduce((sum, d) => sum + Number(d.amount || 0), 0);
          inv.totalReferralCredited = Math.round(((inv.totalReferralCredited || 0) + refSum) * 100) / 100;
          await inv.save();
        }
      } catch (refErr) {
        console.warn(`[ROI Job] Referral distribution notice for user ${user._id}:`, refErr.message);
      }
    }
  }

  console.log(`[ROI Job] Completed. Processed ${processedCount} investments. Total ROI: ₹${totalRoiPaid.toLocaleString('en-IN')}`);

  return {
    success: true,
    processedCount,
    totalRoiPaid,
    date: dateStr,
    processedInvestments
  };
}

module.exports = {
  runDailyRoiJob,
  calculateDailyRoi,
  calculateMonthlyRoi
};
