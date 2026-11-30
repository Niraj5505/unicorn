const assert = require('assert');
const mongoose = require('mongoose');
const { connectDB } = require('../config/database');
const User = require('../models/User');
const Investment = require('../models/Investment');
const Wallet = require('../models/Wallet');
const Reward = require('../models/Reward');
const Transaction = require('../models/Transaction');
const AuditLog = require('../models/AuditLog');
const MilestoneEvent = require('../models/MilestoneEvent');
const adminController = require('../controllers/adminController');
const { evaluateAndAwardRewards, applyInvestmentToUplineMilestone } = require('../services/rewardService');

const results = [];
function record(name, passed, detail = '') {
  results.push({ name, passed, detail });
  console.log(`${passed ? '✅ PASS' : '❌ FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
}

function mockRes() {
  const r = { statusCode: 200, body: null };
  r.status = (c) => { r.statusCode = c; return r; };
  r.json = (b) => { r.body = b; return r; };
  return r;
}

async function runTests() {
  const tag = `ms_${Date.now()}`;
  const userIds = [];

  try {
    await connectDB();
    await Reward.syncIndexes();
    await MilestoneEvent.syncIndexes();

    // Create User 1 (with sufficient investment for 3X cap: ₹1,00,000 -> 3X = ₹3,00,000)
    // and Referral User 2, Referral User 3
    const adm = await User.create({ name: 'MS Admin', email: `${tag}_adm@ms.local`, password: 'TestPassword123!', referralCode: `${tag}_ADM`, role: 'admin', status: 'active' });
    const u1 = await User.create({ name: 'MS User 1', email: `${tag}_u1@ms.local`, password: 'TestPassword123!', referralCode: `${tag}_U1`, status: 'active', activeInvestedAmount: 100000 });
    const u2 = await User.create({ name: 'MS User 2', email: `${tag}_u2@ms.local`, password: 'TestPassword123!', referralCode: `${tag}_U2`, referredBy: u1.referralCode, sponsorId: u1._id, status: 'active' });
    const u3 = await User.create({ name: 'MS User 3', email: `${tag}_u3@ms.local`, password: 'TestPassword123!', referralCode: `${tag}_U3`, referredBy: u1.referralCode, sponsorId: u1._id, status: 'active' });
    userIds.push(adm._id, u1._id, u2._id, u3._id);

    await Investment.create({ userId: u1._id, packageId: 'basic', packageName: 'Basic', tier: 2, amount: 100000, dailyRoiRate: 0.0045, dailyRoiAmount: 450, status: 'confirmed' });

    // 6. Pending & rejected investments must NOT count
    const invPending = await Investment.create({ userId: u2._id, packageId: 'pro', packageName: 'Pro', tier: 3, amount: 500000, dailyRoiRate: 0.0045, dailyRoiAmount: 2250, status: 'pending' });
    const invRejected = await Investment.create({ userId: u3._id, packageId: 'pro', packageName: 'Pro', tier: 3, amount: 500000, dailyRoiRate: 0.0045, dailyRoiAmount: 2250, status: 'rejected' });
    await evaluateAndAwardRewards(u2, invPending);
    await evaluateAndAwardRewards(u3, invRejected);
    const u1AfterInvalid = await User.findById(u1._id);
    record('6. Pending & rejected investments do not count', u1AfterInvalid.milestoneAccumulated === 0 && u1AfterInvalid.milestoneCycle === 1);

    // 1 & 2. Cycle 1 (Plan A): ₹1,00,000 + ₹1,50,000 = ₹2,50,000 -> ₹5,000 bonus & reset to ₹0
    const inv1 = await Investment.create({ userId: u2._id, packageId: 'basic', packageName: 'Basic', tier: 2, amount: 100000, dailyRoiRate: 0.0045, dailyRoiAmount: 450, status: 'confirmed' });
    await evaluateAndAwardRewards(u2, inv1);
    const inv2 = await Investment.create({ userId: u3._id, packageId: 'basic', packageName: 'Basic', tier: 2, amount: 150000, dailyRoiRate: 0.0045, dailyRoiAmount: 675, status: 'confirmed' });
    await evaluateAndAwardRewards(u3, inv2);

    const u1AfterA = await User.findById(u1._id);
    const wAfterA = await Wallet.findOne({ userId: u1._id, type: 'REFERRAL' });
    record('1 & 2. Plan A (₹1L + ₹1.5L) credits ₹5,000 and resets cycle balance to ₹0', wAfterA?.balance === 5000 && u1AfterA.milestoneAccumulated === 0 && u1AfterA.milestoneCycle === 2, `balance=${wAfterA?.balance}, acc=${u1AfterA.milestoneAccumulated}, cycle=${u1AfterA.milestoneCycle}`);

    // 5. Repeated processing of same investment must not generate duplicate bonuses
    await evaluateAndAwardRewards(u3, inv2);
    const wAfterRepeat = await Wallet.findOne({ userId: u1._id, type: 'REFERRAL' });
    record('5. Repeated processing of same investment does not duplicate bonus', wAfterRepeat?.balance === 5000);

    // 4. Plan A investments not included in Plan B: adding ₹2,50,000 in Cycle 2 does NOT complete Plan B (needs ₹5,00,000 fresh)
    const inv3 = await Investment.create({ userId: u2._id, packageId: 'pro', packageName: 'Pro', tier: 3, amount: 250000, dailyRoiRate: 0.0045, dailyRoiAmount: 1125, status: 'confirmed' });
    await evaluateAndAwardRewards(u2, inv3);
    const u1MidB = await User.findById(u1._id);
    const wMidB = await Wallet.findOne({ userId: u1._id, type: 'REFERRAL' });
    record('4. Plan A investments not carried into Plan B (₹2.5L fresh stays in Cycle 2)', u1MidB.milestoneCycle === 2 && u1MidB.milestoneAccumulated === 250000 && wMidB?.balance === 5000, `acc=${u1MidB.milestoneAccumulated}`);

    // 3. Second investment completes Plan B: +₹2,50,000 = ₹5,00,000 fresh -> ₹11,000 bonus (Total ₹16,000)
    const inv4 = await Investment.create({ userId: u3._id, packageId: 'pro', packageName: 'Pro', tier: 3, amount: 250000, dailyRoiRate: 0.0045, dailyRoiAmount: 1125, status: 'confirmed' });
    await evaluateAndAwardRewards(u3, inv4);
    const u1AfterB = await User.findById(u1._id);
    const wAfterB = await Wallet.findOne({ userId: u1._id, type: 'REFERRAL' });
    record('3. Plan B (₹2.5L + ₹2.5L fresh) credits ₹11,000 -> total ₹16,000 & resets to ₹0', wAfterB?.balance === 16000 && u1AfterB.milestoneCycle === 3 && u1AfterB.milestoneAccumulated === 0, `balance=${wAfterB?.balance}, cycle=${u1AfterB.milestoneCycle}`);

    // 7. Concurrent confirmations + excess handling
    const cu1 = await User.create({ name: 'MS Conc U1', email: `${tag}_cu1@ms.local`, password: 'TestPassword123!', referralCode: `${tag}_CU1`, status: 'active', activeInvestedAmount: 100000 });
    const cu2 = await User.create({ name: 'MS Conc U2', email: `${tag}_cu2@ms.local`, password: 'TestPassword123!', referralCode: `${tag}_CU2`, referredBy: cu1.referralCode, sponsorId: cu1._id, status: 'active' });
    userIds.push(cu1._id, cu2._id);
    await Investment.create({ userId: cu1._id, packageId: 'basic', packageName: 'Basic', tier: 2, amount: 100000, dailyRoiRate: 0.0045, dailyRoiAmount: 450, status: 'confirmed' });
    const cinv1 = await Investment.create({ userId: cu2._id, packageId: 'pro', packageName: 'Pro', tier: 3, amount: 150000, dailyRoiRate: 0.0045, dailyRoiAmount: 675, status: 'confirmed' });
    const cinv2 = await Investment.create({ userId: cu2._id, packageId: 'pro', packageName: 'Pro', tier: 3, amount: 150000, dailyRoiRate: 0.0045, dailyRoiAmount: 675, status: 'confirmed' });
    await Promise.allSettled([
      applyInvestmentToUplineMilestone(cu1._id, cinv1, cu2._id),
      applyInvestmentToUplineMilestone(cu1._id, cinv2, cu2._id)
    ]);
    const cu1After = await User.findById(cu1._id);
    const cu1W = await Wallet.findOne({ userId: cu1._id, type: 'REFERRAL' });
    // 150k + 150k = 300k -> Plan A (250k) completes with ₹5,000 bonus, ₹50k excess carried into Cycle 2!
    record('7. Concurrent confirmations & excess carry (₹3L -> Plan A ₹5k + ₹50k excess in Cycle 2)', cu1W?.balance === 5000 && cu1After.milestoneCycle === 2 && cu1After.milestoneAccumulated === 50000, `balance=${cu1W?.balance}, acc=${cu1After.milestoneAccumulated}`);

    // 8. Verify Income Wallet transactions (RANK_BONUS_PLAN_A & RANK_BONUS_PLAN_B), Main Wallet untouched, 3X cap & Admin Panel
    const txnsU1 = await Transaction.find({ userId: u1._id, type: { $in: ['RANK_BONUS_PLAN_A', 'RANK_BONUS_PLAN_B'] } }).sort({ createdAt: 1 });
    const mainWalletU1 = await Wallet.findOne({ userId: u1._id, type: 'MAIN' });
    const extraWallets = await Wallet.countDocuments({ userId: u1._id, type: { $nin: ['MAIN', 'ROI', 'REFERRAL'] } });
    const { getIncomeCapSummary } = require('../services/incomeCapService');
    const capU1 = await getIncomeCapSummary(u1._id);

    const admListRes = mockRes();
    await adminController.getAllRankRewards({ query: { userId: String(u1._id), milestone: 'PLAN_B' }, user: adm }, admListRes, () => {});
    const traceRes = mockRes();
    await adminController.getUserRankTrace({ params: { id: String(u1._id) }, user: adm }, traceRes, () => {});
    record(
      '8. RANK_BONUS_PLAN_A & RANK_BONUS_PLAN_B in Income Wallet, Main Wallet untouched, 3X cap & Admin Panel verified',
      txnsU1.length === 2 &&
        txnsU1[0].type === 'RANK_BONUS_PLAN_A' &&
        txnsU1[0].amount === 5000 &&
        txnsU1[1].type === 'RANK_BONUS_PLAN_B' &&
        txnsU1[1].amount === 11000 &&
        (!mainWalletU1 || mainWalletU1.balance === 0) &&
        extraWallets === 0 &&
        capU1.breakdown.rankReward === 16000 &&
        admListRes.body?.rankRewards?.length === 1 &&
        admListRes.body.rankRewards[0].sourceInvestmentIds?.length === 2 &&
        Boolean(admListRes.body.rankRewards[0].bonusTransactionId) &&
        traceRes.body?.trace?.history?.length === 2,
      `txns=${txnsU1.map(t => t.type).join(',')}, rankCap=${capU1.breakdown.rankReward}, extraWallets=${extraWallets}`
    );

    const passed = results.filter(r => r.passed).length;
    const failed = results.filter(r => !r.passed).length;
    console.log(`\nMILESTONE SUITE SUMMARY: Total=${results.length}, Passed=${passed}, Failed=${failed}`);
    if (failed > 0) process.exitCode = 1;
  } finally {
    if (userIds.length > 0) {
      await Promise.all([
        Investment.deleteMany({ userId: { $in: userIds } }),
        Wallet.deleteMany({ userId: { $in: userIds } }),
        Reward.deleteMany({ userId: { $in: userIds } }),
        MilestoneEvent.deleteMany({ userId: { $in: userIds } }),
        Transaction.deleteMany({ userId: { $in: userIds } }),
        AuditLog.deleteMany({ $or: [{ 'details.userId': { $in: userIds } }, { performedBy: { $in: userIds } }, { entityId: { $in: userIds } }] }),
        User.deleteMany({ _id: { $in: userIds } })
      ]);
    }
    await mongoose.disconnect();
  }
}

runTests().catch(err => {
  console.error('❌ Milestone test suite crashed:', err);
  process.exit(1);
});
