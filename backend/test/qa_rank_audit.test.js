const assert = require('assert');
const mongoose = require('mongoose');
const { connectDB } = require('../config/database');
const User = require('../models/User');
const Investment = require('../models/Investment');
const Wallet = require('../models/Wallet');
const Reward = require('../models/Reward');
const Transaction = require('../models/Transaction');
const AuditLog = require('../models/AuditLog');
const ledgerService = require('../services/ledgerService');
const investmentController = require('../controllers/investmentController');
const adminController = require('../controllers/adminController');
const { runRankJob } = require('../jobs/rankJob');
const {
  RANK_TARGETS,
  getUserBusinessVolumes,
  evaluateRankForUser,
  evaluateAndAwardRewards
} = require('../services/rewardService');

function mockRes() {
  const r = { statusCode: 200, body: null };
  r.status = (c) => { r.statusCode = c; return r; };
  r.json = (b) => { r.body = b; return r; };
  return r;
}

const results = [];
function record(phase, name, passed, detail = '') {
  results.push({ phase, name, passed, detail });
  console.log(`${passed ? '✅ PASS' : '❌ FAIL'} [${phase}] ${name}${detail ? ' — ' + detail : ''}`);
}

async function createTestUser(tag, key, sponsor = null) {
  return User.create({
    name: `QA ${key}`,
    email: `${tag}_${key}@qa.local`,
    password: 'QaPassword123!',
    referralCode: `${tag}_${key}`,
    referredBy: sponsor ? sponsor.referralCode : null,
    sponsorId: sponsor ? sponsor._id : null,
    status: 'active'
  });
}

async function runAuditTests() {
  const tag = `qa_${Date.now()}`;
  const userIds = [];

  try {
    await connectDB();

    // =========================================================================
    // PHASE 2: HIERARCHY & INITIAL BUSINESS
    // =========================================================================
    const A = await createTestUser(tag, 'A');
    const B = await createTestUser(tag, 'B', A);
    const C = await createTestUser(tag, 'C', B);
    const F = await createTestUser(tag, 'F', C);
    const D = await createTestUser(tag, 'D', A);
    const G = await createTestUser(tag, 'G', D);
    const E = await createTestUser(tag, 'E', A);
    const X = await createTestUser(tag, 'X'); // Unrelated user
    userIds.push(A._id, B._id, C._id, F._id, D._id, G._id, E._id, X._id);

    const invB = await Investment.create({ userId: B._id, packageId: 'basic', packageName: 'Basic Growth', tier: 2, amount: 100000, dailyRoiRate: 0.0045, dailyRoiAmount: 450, status: 'confirmed' });
    await evaluateAndAwardRewards(B, invB);

    const invC = await Investment.create({ userId: C._id, packageId: 'basic', packageName: 'Basic Growth', tier: 2, amount: 150000, dailyRoiRate: 0.0045, dailyRoiAmount: 675, status: 'confirmed' });
    await evaluateAndAwardRewards(C, invC);

    const invD = await Investment.create({ userId: D._id, packageId: 'basic', packageName: 'Basic Growth', tier: 2, amount: 50000, dailyRoiRate: 0.0045, dailyRoiAmount: 225, status: 'confirmed' });
    await evaluateAndAwardRewards(D, invD);

    const [volA, volB, volC, volD, volE, volX] = await Promise.all([
      getUserBusinessVolumes(A._id, A.referralCode),
      getUserBusinessVolumes(B._id, B.referralCode),
      getUserBusinessVolumes(C._id, C.referralCode),
      getUserBusinessVolumes(D._id, D.referralCode),
      getUserBusinessVolumes(E._id, E.referralCode),
      getUserBusinessVolumes(X._id, X.referralCode)
    ]);

    record('Phase 2', 'User A total business = ₹3,00,000', volA.totalBusiness === 300000, `got ${volA.totalBusiness}`);
    record('Phase 2', 'User B total business = ₹1,50,000 (team only, excl. B? Wait: B personal 1L + C 1.5L = 2.5L)', volB.networkVolume === 150000 && volB.personalVolume === 100000, `network=${volB.networkVolume}, personal=${volB.personalVolume}`);
    record('Phase 2', 'User C team business = ₹0, personal = ₹1,50,000', volC.networkVolume === 0 && volC.personalVolume === 150000, `network=${volC.networkVolume}, personal=${volC.personalVolume}`);
    record('Phase 2', 'User D total business = ₹50,000', volD.totalBusiness === 50000, `got ${volD.totalBusiness}`);
    record('Phase 2', 'User E total business = ₹0', volE.totalBusiness === 0, `got ${volE.totalBusiness}`);
    record('Phase 2', 'Unrelated User X total business = ₹0', volX.totalBusiness === 0, `got ${volX.totalBusiness}`);

    // =========================================================================
    // PHASE 3: DEEP AGGREGATION (F & G) + PERSONAL INVESTMENT
    // =========================================================================
    const invF = await Investment.create({ userId: F._id, packageId: 'basic', packageName: 'Basic Growth', tier: 2, amount: 200000, dailyRoiRate: 0.0045, dailyRoiAmount: 900, status: 'confirmed' });
    await evaluateAndAwardRewards(F, invF);

    const volA_afterF = await getUserBusinessVolumes(A._id, A.referralCode);
    const volB_afterF = await getUserBusinessVolumes(B._id, B.referralCode);
    const volC_afterF = await getUserBusinessVolumes(C._id, C.referralCode);
    record('Phase 3', 'Level-3 F (₹2L) aggregates to A (₹5L), B (₹4.5L), C (₹3.5L)', volA_afterF.totalBusiness === 500000 && volB_afterF.totalBusiness === 450000 && volC_afterF.totalBusiness === 350000, `A=${volA_afterF.totalBusiness}, B=${volB_afterF.totalBusiness}, C=${volC_afterF.totalBusiness}`);

    const invA = await Investment.create({ userId: A._id, packageId: 'basic', packageName: 'Basic Growth', tier: 2, amount: 50000, dailyRoiRate: 0.0045, dailyRoiAmount: 225, status: 'confirmed' });
    await evaluateAndAwardRewards(A, invA);
    const volA_personal = await getUserBusinessVolumes(A._id, A.referralCode);
    record('Phase 3', 'User A personal investment (₹50k) included once -> ₹5,50,000', volA_personal.personalVolume === 50000 && volA_personal.totalBusiness === 550000, `personal=${volA_personal.personalVolume}, total=${volA_personal.totalBusiness}`);

    // =========================================================================
    // PHASE 5: INCOME WALLET, MAIN WALLET, TRANSACTION & REWARD HISTORY
    // =========================================================================
    const [refWalletA, mainWalletA, txnsA, rewardsA, auditsA] = await Promise.all([
      Wallet.findOne({ userId: A._id, type: 'REFERRAL' }),
      Wallet.findOne({ userId: A._id, type: 'MAIN' }),
      Transaction.find({ userId: A._id, type: 'rank_reward' }),
      Reward.find({ userId: A._id, type: 'rank_bonus' }),
      AuditLog.find({ 'details.userId': A._id, action: 'RANK_REWARD_CREDITED' })
    ]);
    // A reached 2.5L (₹5,000) and 5L (₹11,000) => ₹16,000
    record('Phase 5', 'User A Income Wallet credited ₹16,000 (₹5k + ₹11k)', refWalletA?.balance === 16000, `balance=${refWalletA?.balance}`);
    record('Phase 5', 'User A Main Wallet untouched (0)', !mainWalletA || mainWalletA.balance === 0, `mainBalance=${mainWalletA?.balance || 0}`);
    record('Phase 5', 'Transaction ledger has 2 rank_reward entries', txnsA.length === 2, `count=${txnsA.length}`);
    record('Phase 5', 'Reward history has 2 entries & AuditLog has 2 entries', rewardsA.length === 2 && auditsA.length === 2, `rewards=${rewardsA.length}, audits=${auditsA.length}`);

    // Duplicate prevention
    await evaluateAndAwardRewards(F, invF);
    const refWalletA_dup = await Wallet.findOne({ userId: A._id, type: 'REFERRAL' });
    record('Phase 5', 'Duplicate evaluation does not double-credit', refWalletA_dup?.balance === 16000, `balance=${refWalletA_dup?.balance}`);

    // =========================================================================
    // PHASE 4: BOUNDARY TESTING (target - 1, target, target + 1)
    // =========================================================================
    const BND = await createTestUser(tag, 'BND');
    userIds.push(BND._id);
    // 1 below 2,50,000
    const bnd1 = await Investment.create({ userId: BND._id, packageId: 'pro', packageName: 'Custom', tier: 3, amount: 249999, dailyRoiRate: 0.0045, dailyRoiAmount: 1125, status: 'confirmed' });
    await evaluateAndAwardRewards(BND, bnd1);
    const bndRewards1 = await Reward.find({ userId: BND._id, type: 'rank_bonus' });
    record('Phase 4', '₹2,49,999 (target - 1) awards 0 ranks', bndRewards1.length === 0, `count=${bndRewards1.length}`);

    // +₹1 -> exact 2,50,000
    const bnd2 = await Investment.create({ userId: BND._id, packageId: 'starter', packageName: 'Custom', tier: 1, amount: 1, dailyRoiRate: 0.0045, dailyRoiAmount: 0, status: 'confirmed' });
    await evaluateAndAwardRewards(BND, bnd2);
    const bndW2 = await Wallet.findOne({ userId: BND._id, type: 'REFERRAL' });
    record('Phase 4', '₹2,50,000 (exact) awards ₹5,000', bndW2?.balance === 5000, `balance=${bndW2?.balance}`);

    // Test 1Cr tier (₹1,00,00,000) -> 3% pendingCalculationBase
    const bnd3 = await Investment.create({ userId: BND._id, packageId: 'crown', packageName: 'Crown', tier: 7, amount: 9750000, dailyRoiRate: 0.0045, dailyRoiAmount: 43875, status: 'confirmed' });
    await evaluateAndAwardRewards(BND, bnd3);
    const bndRewardsAll = await Reward.find({ userId: BND._id, type: 'rank_bonus' }).sort({ targetVolume: 1 });
    const bndW3 = await Wallet.findOne({ userId: BND._id, type: 'REFERRAL' });
    record('Phase 4', '₹1,00,00,000 unlocks all 6 milestones (₹1,81,000 cash + 3% pending)', bndRewardsAll.length === 6 && bndW3?.balance === 181000 && bndRewardsAll[5].bonusPercentage === 3, `milestones=${bndRewardsAll.length}, cash=${bndW3?.balance}, pct=${bndRewardsAll[5]?.bonusPercentage}`);

    // =========================================================================
    // PHASE 6: NEGATIVE & CONCURRENCY TESTING
    // =========================================================================
    const NEG = await createTestUser(tag, 'NEG');
    userIds.push(NEG._id);
    await Investment.create({ userId: NEG._id, packageId: 'pro', packageName: 'Pro', tier: 3, amount: 300000, dailyRoiRate: 0.0045, dailyRoiAmount: 1350, status: 'pending' });
    await Investment.create({ userId: NEG._id, packageId: 'pro', packageName: 'Pro', tier: 3, amount: 300000, dailyRoiRate: 0.0045, dailyRoiAmount: 1350, status: 'rejected' });
    await Investment.create({ userId: NEG._id, packageId: 'pro', packageName: 'Pro', tier: 3, amount: 300000, dailyRoiRate: 0.0045, dailyRoiAmount: 1350, status: 'cancelled' });
    await Transaction.create({ userId: NEG._id, walletType: 'MAIN', type: 'transfer', amount: 500000, entryType: 'credit', description: 'P2P Transfer' });
    await evaluateAndAwardRewards(NEG);
    const volNeg = await getUserBusinessVolumes(NEG._id, NEG.referralCode);
    record('Phase 6', 'Pending/rejected/cancelled investments & P2P transfers excluded', volNeg.totalBusiness === 0, `total=${volNeg.totalBusiness}`);

    // Concurrent investment confirmation test
    const CONC_U = await createTestUser(tag, 'CONC_U');
    const CONC_D1 = await createTestUser(tag, 'CONC_D1', CONC_U);
    const CONC_D2 = await createTestUser(tag, 'CONC_D2', CONC_U);
    userIds.push(CONC_U._id, CONC_D1._id, CONC_D2._id);
    await Investment.create({ userId: CONC_U._id, packageId: 'starter', packageName: 'Starter', tier: 1, amount: 10000, dailyRoiRate: 0.0045, dailyRoiAmount: 45, status: 'confirmed' });

    const ci1 = await Investment.create({ userId: CONC_D1._id, packageId: 'pro', packageName: 'Pro', tier: 3, amount: 250000, dailyRoiRate: 0.0045, dailyRoiAmount: 1125, status: 'confirmed' });
    const ci2 = await Investment.create({ userId: CONC_D2._id, packageId: 'pro', packageName: 'Pro', tier: 3, amount: 250000, dailyRoiRate: 0.0045, dailyRoiAmount: 1125, status: 'confirmed' });

    await Promise.allSettled([
      evaluateAndAwardRewards(CONC_D1, ci1),
      evaluateAndAwardRewards(CONC_D2, ci2)
    ]);
    const concW = await Wallet.findOne({ userId: CONC_U._id, type: 'REFERRAL' });
    const concTxns = await Transaction.find({ userId: CONC_U._id, type: 'rank_reward' });
    record('Phase 6', 'Concurrent confirmations do not double-credit Income Wallet (expected ₹16,000)', concW?.balance === 16000 && concTxns.length === 2, `walletBalance=${concW?.balance}, txns=${concTxns.length}`);

    // =========================================================================
    // PHASE 8: PRODUCTION-READINESS CONCURRENCY, INDEX, REVERSAL & ADMIN TESTS
    // =========================================================================
    // Sync Reward unique index first
    await Reward.syncIndexes();

    // 8.1 Two simultaneous wallet credits with same idempotencyKey
    const IDEM_U = await createTestUser(tag, 'IDEM_U');
    userIds.push(IDEM_U._id);
    await Investment.create({ userId: IDEM_U._id, packageId: 'starter', packageName: 'Starter', tier: 1, amount: 10000, dailyRoiRate: 0.0045, dailyRoiAmount: 45, status: 'confirmed' });
    const sameKey = `idem_race_${tag}`;
    await Promise.allSettled([
      ledgerService.credit({ userId: IDEM_U._id, walletType: 'referral', amount: 5000, type: 'rank_reward', description: 'Race 1', idempotencyKey: sameKey }),
      ledgerService.credit({ userId: IDEM_U._id, walletType: 'referral', amount: 5000, type: 'rank_reward', description: 'Race 2', idempotencyKey: sameKey })
    ]);
    const idemW = await Wallet.findOne({ userId: IDEM_U._id, type: 'REFERRAL' });
    const idemTxns = await Transaction.find({ userId: IDEM_U._id, idempotencyKey: sameKey });
    record('Phase 8', 'Simultaneous ledgerService.credit with same idempotencyKey credits once', idemW?.balance === 5000 && idemTxns.length === 1, `balance=${idemW?.balance}, txns=${idemTxns.length}`);

    // 8.2 Two simultaneous admin investment approvals
    const ADM = await createTestUser(tag, 'ADM');
    const APPR_U = await createTestUser(tag, 'APPR_U');
    const APPR_D = await createTestUser(tag, 'APPR_D', APPR_U);
    userIds.push(ADM._id, APPR_U._id, APPR_D._id);
    await Investment.create({ userId: APPR_U._id, packageId: 'starter', packageName: 'Starter', tier: 1, amount: 10000, dailyRoiRate: 0.0045, dailyRoiAmount: 45, status: 'confirmed' });
    const pendingInv = await Investment.create({ userId: APPR_D._id, packageId: 'pro', packageName: 'Pro Trader', tier: 3, amount: 250000, dailyRoiRate: 0.0045, dailyRoiAmount: 1125, status: 'pending' });
    const req1 = { params: { id: String(pendingInv._id) }, body: {}, user: ADM };
    const req2 = { params: { id: String(pendingInv._id) }, body: {}, user: ADM };
    const res1 = mockRes();
    const res2 = mockRes();
    let err1 = null;
    let err2 = null;
    await Promise.all([
      investmentController.approveInvestment(req1, res1, (e) => { err1 = e; }),
      investmentController.approveInvestment(req2, res2, (e) => { err2 = e; })
    ]);
    const oneSucceeded = (res1.body?.success && !err1 && err2) || (res2.body?.success && !err2 && err1);
    const apprW = await Wallet.findOne({ userId: APPR_U._id, type: 'REFERRAL' });
    record('Phase 8', 'Simultaneous approveInvestment allows only 1 approval & 1 bonus', Boolean(oneSucceeded) && apprW?.balance === 5000, `err1=${err1?.message || 'none'}, err2=${err2?.message || 'none'}, balance=${apprW?.balance}`);

    // 8.3 Duplicate Reward insertion blocked by unique compound index
    let dupRewardBlocked = false;
    try {
      await Reward.create({ userId: APPR_U._id, type: 'rank_bonus', rewardName: 'Bronze Leader', targetVolume: 250000, bonusAmount: 5000, status: 'claimed' });
    } catch (e) {
      if (e && e.code === 11000) dupRewardBlocked = true;
    }
    record('Phase 8', 'Duplicate Reward insertion blocked by MongoDB unique index', dupRewardBlocked);

    // 8.4 Confirmed investment reversal + repeated reversal + rank recalculation + audit
    const revRes1 = mockRes();
    let revErr1 = null;
    await investmentController.reverseInvestment({ params: { id: String(pendingInv._id) }, body: { reason: 'QA Chargeback' }, user: ADM }, revRes1, (e) => { revErr1 = e; });
    const revInvAfter = await Investment.findById(pendingInv._id);
    const apprUAfterRev = await User.findById(APPR_U._id);
    const revAudit = await AuditLog.findOne({ entityId: pendingInv._id, action: 'REVERSE_INVESTMENT' });
    const flagAudit = await AuditLog.findOne({ 'details.reversedInvestmentId': pendingInv._id, action: 'RANK_REWARD_REVERSAL_REVIEW' });
    record('Phase 8', 'reverseInvestment cancels investment, recalculates upline rank & logs audit', !revErr1 && revInvAfter.status === 'cancelled' && apprUAfterRev.rank === 'Starter UC Fincorp' && Boolean(revAudit) && Boolean(flagAudit), `status=${revInvAfter.status}, rank=${apprUAfterRev.rank}`);

    // Repeated reversal blocked
    const revRes2 = mockRes();
    let revErr2 = null;
    await investmentController.reverseInvestment({ params: { id: String(pendingInv._id) }, body: {}, user: ADM }, revRes2, (e) => { revErr2 = e; });
    record('Phase 8', 'Repeated investment reversal rejected', Boolean(revErr2 && revErr2.statusCode === 400), `err=${revErr2?.message}`);

    // 8.5 Admin rank traceability endpoint
    const traceRes = mockRes();
    let traceErr = null;
    await adminController.getUserRankTrace({ params: { id: String(A._id) }, user: ADM }, traceRes, (e) => { traceErr = e; });
    const tr = traceRes.body?.trace;
    record('Phase 8', 'Admin getUserRankTrace returns hierarchy, contributing investments & txns', !traceErr && tr?.totalBusiness === 550000 && tr?.contributingInvestments?.length === 5 && tr?.rankTransactions?.length === 2, `total=${tr?.totalBusiness}, invs=${tr?.contributingInvestments?.length}, txns=${tr?.rankTransactions?.length}`);

    // 8.5b Scheduled rankJob runs cleanly with evaluateRankForUser
    const jobRes = await runRankJob();
    record('Phase 8', 'Scheduled rankJob completes with evaluateRankForUser', typeof jobRes?.rewardedCount === 'number', `rewardedCount=${jobRes?.rewardedCount}`);

    // 8.6 Manual rank override security (invalid rejected, valid audited)
    const ovErrRes = mockRes();
    let ovErr = null;
    await adminController.updateUserStatus({ params: { id: String(A._id) }, body: { rank: 'Fake Hacker Rank' }, user: ADM }, ovErrRes, (e) => { ovErr = e; });
    const ovOkRes = mockRes();
    await adminController.updateUserStatus({ params: { id: String(A._id) }, body: { rank: 'Bronze Leader', reason: 'QA test override' }, user: ADM }, ovOkRes, () => {});
    const ovAudit = await AuditLog.findOne({ entityId: A._id, action: 'MANUAL_RANK_OVERRIDE' });
    record('Phase 8', 'Manual rank override validates rank & records audit log', Boolean(ovErr && ovErr.statusCode === 400) && Boolean(ovAudit && ovAudit.details.newRank === 'Bronze Leader'));

    const passedCount = results.filter(r => r.passed).length;
    const failedCount = results.filter(r => !r.passed).length;
    console.log(`\nSUMMARY: Total=${results.length}, Passed=${passedCount}, Failed=${failedCount}`);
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

runAuditTests().catch(err => {
  console.error('❌ Audit script crashed:', err);
  process.exit(1);
});
