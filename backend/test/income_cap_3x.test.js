const assert = require('assert');
const mongoose = require('mongoose');
const { connectDB } = require('../config/database');
const User = require('../models/User');
const Investment = require('../models/Investment');
const Wallet = require('../models/Wallet');
const Transaction = require('../models/Transaction');
const Reward = require('../models/Reward');
const AuditLog = require('../models/AuditLog');
const ledgerService = require('../services/ledgerService');
const adminController = require('../controllers/adminController');
const { getIncomeCapSummary } = require('../services/incomeCapService');

function mockRes() {
  const r = { statusCode: 200, body: null };
  r.status = (c) => { r.statusCode = c; return r; };
  r.json = (b) => { r.body = b; return r; };
  return r;
}

const results = [];
function record(name, passed, detail = '') {
  results.push({ name, passed, detail });
  console.log(`${passed ? '✅ PASS' : '❌ FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
}

async function runTests() {
  const tag = `cap3x_${Date.now()}`;
  const userIds = [];

  try {
    await connectDB();

    // Create test user with ₹1,00,000 confirmed investment -> 3X Limit = ₹3,00,000
    const user = await User.create({
      name: 'Cap3X Test User',
      email: `${tag}_u@test.local`,
      password: 'TestPassword123!',
      referralCode: `${tag}_U`,
      status: 'active',
      activeInvestedAmount: 100000
    });
    userIds.push(user._id);

    await Investment.create({
      userId: user._id,
      packageId: 'basic',
      packageName: 'Basic Growth',
      tier: 2,
      amount: 100000,
      dailyRoiRate: 0.0045,
      dailyRoiAmount: 450,
      status: 'confirmed'
    });

    // Non-income transactions must NOT count toward 3X cap
    await ledgerService.credit({ userId: user._id, walletType: 'main', amount: 500000, type: 'deposit', description: 'Test deposit' });
    await ledgerService.credit({ userId: user._id, walletType: 'main', amount: 100000, type: 'transfer', description: 'Test P2P transfer' });
    await ledgerService.credit({ userId: user._id, walletType: 'main', amount: 50000, type: 'refund', description: 'Test refund' });

    const s0 = await getIncomeCapSummary(user._id);
    record('0. Non-income txns (deposit/transfer/refund) excluded from 3X', s0.maxIncomeLimit === 300000 && s0.totalIncomeReceived === 0 && s0.remainingIncome === 300000, `max=${s0.maxIncomeLimit}, received=${s0.totalIncomeReceived}`);

    // 1. User receives income below 3X (₹2,00,000 -> ACTIVE; +₹50,000 -> NEAR_LIMIT at 83.3%)
    await ledgerService.credit({ userId: user._id, walletType: 'roi', amount: 200000, type: 'roi_credit', description: 'ROI 1' });
    const s1 = await getIncomeCapSummary(user._id);
    record('1a. Income below 80% keeps ACTIVE status', s1.totalIncomeReceived === 200000 && s1.incomeStatus === 'ACTIVE', `received=${s1.totalIncomeReceived}, status=${s1.incomeStatus}`);

    await ledgerService.credit({ userId: user._id, walletType: 'referral', amount: 50000, type: 'referral_bonus', description: 'Ref 1' });
    const s1b = await getIncomeCapSummary(user._id);
    record('1b. Income >= 80% transitions to NEAR_LIMIT', s1b.totalIncomeReceived === 250000 && s1b.incomeStatus === 'NEAR_LIMIT', `received=${s1b.totalIncomeReceived}, status=${s1b.incomeStatus}`);

    // 4. Partial income credit at 3X boundary (2,90,000 + 20,000 -> credits only 10,000 -> reaches exact 3X)
    const rPre = await ledgerService.credit({ userId: user._id, walletType: 'roi', amount: 40000, type: 'roi_credit', description: 'ROI 2' });
    const rPartial = await ledgerService.credit({ userId: user._id, walletType: 'roi', amount: 20000, type: 'roi_credit', description: 'ROI Partial' });
    const s2 = await getIncomeCapSummary(user._id);
    record('2 & 4. Partial credit at boundary (₹10k of ₹20k) reaches exact 3X & MAX_LIMIT_REACHED', rPartial.amountCredited === 10000 && rPartial.isPartialCap === true && s2.totalIncomeReceived === 300000 && s2.remainingIncome === 0 && s2.incomeStatus === 'MAX_LIMIT_REACHED', `credited=${rPartial.amountCredited}, total=${s2.totalIncomeReceived}, status=${s2.incomeStatus}`);

    // 3, 5, 6, 7. Exceeding 3X: ROI, Referral, Rank Reward all stop at 3X
    const rStopRoi = await ledgerService.credit({ userId: user._id, walletType: 'roi', amount: 5000, type: 'roi_credit', description: 'Blocked ROI' });
    const rStopRef = await ledgerService.credit({ userId: user._id, walletType: 'referral', amount: 5000, type: 'referral_bonus', description: 'Blocked Ref' });
    const rStopRank = await ledgerService.credit({ userId: user._id, walletType: 'referral', amount: 5000, type: 'rank_reward', description: 'Blocked Rank' });
    const s3 = await getIncomeCapSummary(user._id);
    record('3, 5, 6, 7. ROI, Referral & Rank Reward all blocked at 3X', rStopRoi.cappedOut && rStopRef.cappedOut && rStopRank.cappedOut && s3.totalIncomeReceived === 300000, `total=${s3.totalIncomeReceived}`);

    // 9. Duplicate income event rejected
    const dupKey = `dup_income_${tag}`;
    const d1 = await ledgerService.credit({ userId: user._id, walletType: 'roi', amount: 100, type: 'deposit', description: 'Dup check', idempotencyKey: dupKey });
    const d2 = await ledgerService.credit({ userId: user._id, walletType: 'roi', amount: 100, type: 'deposit', description: 'Dup check', idempotencyKey: dupKey });
    record('9. Duplicate idempotencyKey rejected', !d1.duplicate && d2.duplicate === true);

    // 10. Reversal recalculates eligibility
    const revResult = await ledgerService.reverseIncomeTransaction(rPartial.transaction._id, user._id, 'QA Reversal');
    const sAfterRev = await getIncomeCapSummary(user._id);
    const reversedTx = await Transaction.findById(rPartial.transaction._id);
    record('10. Income reversal restores remaining eligibility & preserves history', reversedTx.status === 'reversed' && sAfterRev.totalIncomeReceived === 290000 && sAfterRev.remainingIncome === 10000 && sAfterRev.incomeStatus === 'NEAR_LIMIT', `received=${sAfterRev.totalIncomeReceived}, remaining=${sAfterRev.remainingIncome}, status=${sAfterRev.incomeStatus}`);

    // 8. Simultaneous income events (ROI + Referral + Rank) do NOT exceed 3X
    const concUser = await User.create({
      name: 'Cap3X Concurrent User',
      email: `${tag}_conc@test.local`,
      password: 'TestPassword123!',
      referralCode: `${tag}_CONC`,
      status: 'active',
      activeInvestedAmount: 100000
    });
    userIds.push(concUser._id);
    await Investment.create({
      userId: concUser._id,
      packageId: 'basic',
      packageName: 'Basic Growth',
      tier: 2,
      amount: 100000,
      dailyRoiRate: 0.0045,
      dailyRoiAmount: 450,
      status: 'confirmed'
    });
    // Pre-credit ₹2,85,000 -> remaining ₹15,000; fire 3 simultaneous ₹10,000 events (ROI + Ref + Rank = ₹30,000)
    await ledgerService.credit({ userId: concUser._id, walletType: 'roi', amount: 285000, type: 'roi_credit', description: 'Pre-fill' });
    await Promise.allSettled([
      ledgerService.credit({ userId: concUser._id, walletType: 'roi', amount: 10000, type: 'roi_credit', description: 'Conc ROI' }),
      ledgerService.credit({ userId: concUser._id, walletType: 'referral', amount: 10000, type: 'referral_bonus', description: 'Conc Ref' }),
      ledgerService.credit({ userId: concUser._id, walletType: 'referral', amount: 10000, type: 'rank_reward', description: 'Conc Rank' })
    ]);
    const sConc = await getIncomeCapSummary(concUser._id);
    record('8. Simultaneous ROI + Referral + Rank credits never exceed 3X (₹3,00,000)', sConc.totalIncomeReceived === 300000 && sConc.remainingIncome === 0 && sConc.incomeStatus === 'MAX_LIMIT_REACHED', `received=${sConc.totalIncomeReceived}, status=${sConc.incomeStatus}`);

    // 11. Admin Income Status Resume Validation (below 80%, 80-99.99%, 100%, >100%, STOPPED, no audit on reject)
    const admUser = await User.create({ name: 'Cap3X Admin', email: `${tag}_adm@test.local`, password: 'TestPassword123!', referralCode: `${tag}_ADM`, role: 'admin', status: 'active' });
    const ovUser = await User.create({ name: 'Cap3X Override User', email: `${tag}_ov@test.local`, password: 'TestPassword123!', referralCode: `${tag}_OV`, status: 'active', activeInvestedAmount: 100000 });
    userIds.push(admUser._id, ovUser._id);
    await Investment.create({ userId: ovUser._id, packageId: 'basic', packageName: 'Basic', tier: 2, amount: 100000, dailyRoiRate: 0.0045, dailyRoiAmount: 450, status: 'confirmed' });

    // 11a. STOPPED override works
    const stopRes = mockRes();
    let stopErr = null;
    await adminController.updateUserIncomeStatus({ params: { id: String(ovUser._id) }, body: { incomeStatus: 'STOPPED', reason: 'Manual hold' }, user: admUser }, stopRes, (e) => { stopErr = e; });
    record('11a. STOPPED override works correctly', !stopErr && stopRes.body?.incomeStatus === 'STOPPED');

    // 11b. ACTIVE resume below 80% allowed -> ACTIVE
    await ledgerService.credit({ userId: ovUser._id, walletType: 'roi', amount: 100000, type: 'roi_credit', description: 'Under 80%' }); // blocked while STOPPED!
    const resBelow = mockRes();
    let errBelow = null;
    await adminController.updateUserIncomeStatus({ params: { id: String(ovUser._id) }, body: { incomeStatus: 'ACTIVE', reason: 'Resume under 80%' }, user: admUser }, resBelow, (e) => { errBelow = e; });
    record('11b. ACTIVE resume below 80% allowed', !errBelow && resBelow.body?.incomeStatus === 'ACTIVE', `status=${resBelow.body?.incomeStatus}`);

    // 11c. ACTIVE resume at 80-99.99% allowed -> NEAR_LIMIT
    await ledgerService.credit({ userId: ovUser._id, walletType: 'roi', amount: 250000, type: 'roi_credit', description: '83.3%' });
    await adminController.updateUserIncomeStatus({ params: { id: String(ovUser._id) }, body: { incomeStatus: 'STOPPED', reason: 'Hold at 83%' }, user: admUser }, mockRes(), () => {});
    const resNear = mockRes();
    let errNear = null;
    await adminController.updateUserIncomeStatus({ params: { id: String(ovUser._id) }, body: { incomeStatus: 'ACTIVE', reason: 'Resume at 83%' }, user: admUser }, resNear, (e) => { errNear = e; });
    record('11c. ACTIVE resume at 80-99.99% allowed and returns NEAR_LIMIT', !errNear && resNear.body?.incomeStatus === 'NEAR_LIMIT', `status=${resNear.body?.incomeStatus}`);

    // 11d. ACTIVE resume at 100% rejected with 400 and NO audit event
    await ledgerService.credit({ userId: ovUser._id, walletType: 'roi', amount: 50000, type: 'roi_credit', description: 'Reach 100%' });
    const auditBefore100 = await AuditLog.countDocuments({ entityId: ovUser._id, action: 'MANUAL_INCOME_STATUS_OVERRIDE' });
    const res100 = mockRes();
    let err100 = null;
    await adminController.updateUserIncomeStatus({ params: { id: String(ovUser._id) }, body: { incomeStatus: 'ACTIVE', reason: 'Try resume at 100%' }, user: admUser }, res100, (e) => { err100 = e; });
    const auditAfter100 = await AuditLog.countDocuments({ entityId: ovUser._id, action: 'MANUAL_INCOME_STATUS_OVERRIDE' });
    record('11d. ACTIVE resume at 100% rejected with HTTP 400 & no audit event', err100?.statusCode === 400 && err100?.message === 'Cannot resume income: user has already reached their 3X maximum income limit.' && auditAfter100 === auditBefore100, `err=${err100?.message}`);

    // 11e. ACTIVE resume above 100% (e.g. historical > 3X) rejected with 400 & no audit event
    await Transaction.create({ userId: ovUser._id, walletType: 'ROI', type: 'roi_credit', amount: 10000, entryType: 'credit', description: 'Historical >100%' });
    const resOver = mockRes();
    let errOver = null;
    await adminController.updateUserIncomeStatus({ params: { id: String(ovUser._id) }, body: { incomeStatus: 'ACTIVE', reason: 'Try resume >100%' }, user: admUser }, resOver, (e) => { errOver = e; });
    const auditAfterOver = await AuditLog.countDocuments({ entityId: ovUser._id, action: 'MANUAL_INCOME_STATUS_OVERRIDE' });
    record('11e. ACTIVE resume above 100% rejected with HTTP 400 & no audit event', errOver?.statusCode === 400 && auditAfterOver === auditBefore100, `err=${errOver?.message}`);

    const passedCount = results.filter(r => r.passed).length;
    const failedCount = results.filter(r => !r.passed).length;
    console.log(`\nSUMMARY: Total=${results.length}, Passed=${passedCount}, Failed=${failedCount}`);
    if (failedCount > 0) process.exitCode = 1;
  } finally {
    if (userIds.length > 0) {
      await Promise.all([
        Investment.deleteMany({ userId: { $in: userIds } }),
        Wallet.deleteMany({ userId: { $in: userIds } }),
        Reward.deleteMany({ userId: { $in: userIds } }),
        Transaction.deleteMany({ userId: { $in: userIds } }),
        AuditLog.deleteMany({ $or: [{ 'details.userId': { $in: userIds } }, { performedBy: { $in: userIds } }, { entityId: { $in: userIds } }] }),
        User.deleteMany({ _id: { $in: userIds } })
      ]);
    }
    await mongoose.disconnect();
  }
}

runTests().catch(err => {
  console.error('❌ 3X Cap test crashed:', err);
  process.exit(1);
});
