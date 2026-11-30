const { spawn } = require('child_process');
const path = require('path');
const mongoose = require('mongoose');
const { connectDB } = require('../config/database');
const User = require('../models/User');
const Investment = require('../models/Investment');
const Wallet = require('../models/Wallet');
const Transaction = require('../models/Transaction');
const Reward = require('../models/Reward');
const AuditLog = require('../models/AuditLog');
const ledgerService = require('../services/ledgerService');
const { getIncomeCapSummary } = require('../services/incomeCapService');

const WORKER = path.join(__dirname, 'multi_proc_worker.js');

function runWorker(args) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [WORKER, ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => { out += d.toString(); });
    child.stderr.on('data', (d) => { err += d.toString(); });
    child.on('close', (code) => {
      resolve({ code, out: out.trim(), err: err.trim() });
    });
  });
}

async function main() {
  const tag = `mp_${Date.now()}`;
  const userIds = [];
  await connectDB();

  try {
    // Test 1: 3 independent Node.js processes crediting ROI + Referral + Rank at boundary (remaining = ₹15,000, total requested = ₹30,000)
    const u1 = await User.create({
      name: 'MP Boundary User',
      email: `${tag}_u1@test.local`,
      password: 'TestPassword123!',
      referralCode: `${tag}_U1`,
      status: 'active',
      activeInvestedAmount: 100000
    });
    userIds.push(u1._id);
    await Investment.create({
      userId: u1._id, packageId: 'basic', packageName: 'Basic', tier: 2, amount: 100000,
      dailyRoiRate: 0.0045, dailyRoiAmount: 450, status: 'confirmed'
    });
    await ledgerService.credit({ userId: u1._id, walletType: 'roi', amount: 285000, type: 'roi_credit', description: 'Pre-fill 285k' });

    const r1 = await Promise.all([
      runWorker(['credit', String(u1._id), 'roi', '10000', 'roi_credit']),
      runWorker(['credit', String(u1._id), 'referral', '10000', 'referral_bonus']),
      runWorker(['credit', String(u1._id), 'referral', '10000', 'rank_reward'])
    ]);
    const s1 = await getIncomeCapSummary(u1._id);
    console.log('MP Test 1 (ROI+Ref+Rank across 3 OS processes):', { totalIncomeReceived: s1.totalIncomeReceived, maxIncomeLimit: s1.maxIncomeLimit, status: s1.incomeStatus, workers: r1.map(x => x.out) });

    // Test 2: 2 independent OS processes with same idempotencyKey
    const u2 = await User.create({
      name: 'MP Idem User',
      email: `${tag}_u2@test.local`,
      password: 'TestPassword123!',
      referralCode: `${tag}_U2`,
      status: 'active',
      activeInvestedAmount: 100000
    });
    userIds.push(u2._id);
    await Investment.create({
      userId: u2._id, packageId: 'basic', packageName: 'Basic', tier: 2, amount: 100000,
      dailyRoiRate: 0.0045, dailyRoiAmount: 450, status: 'confirmed'
    });
    const idemKey = `mp_idem_${tag}`;
    const r2 = await Promise.all([
      runWorker(['credit_idem', String(u2._id), '5000', idemKey]),
      runWorker(['credit_idem', String(u2._id), '5000', idemKey])
    ]);
    const s2 = await getIncomeCapSummary(u2._id);
    const tx2 = await Transaction.find({ userId: u2._id, idempotencyKey: idemKey });
    console.log('MP Test 2 (Duplicate idempotencyKey across 2 OS processes):', { totalIncomeReceived: s2.totalIncomeReceived, txCount: tx2.length, workers: r2.map(x => x.out) });

    // Test 3: 2 independent OS processes simultaneously calling approveInvestment
    const adm = await User.create({ name: 'MP Admin', email: `${tag}_adm@test.local`, password: 'TestPassword123!', referralCode: `${tag}_ADM`, role: 'admin', status: 'active' });
    const up3 = await User.create({ name: 'MP Upline', email: `${tag}_up3@test.local`, password: 'TestPassword123!', referralCode: `${tag}_UP3`, status: 'active' });
    const dn3 = await User.create({ name: 'MP Downline', email: `${tag}_dn3@test.local`, password: 'TestPassword123!', referralCode: `${tag}_DN3`, referredBy: up3.referralCode, sponsorId: up3._id, status: 'active' });
    userIds.push(adm._id, up3._id, dn3._id);
    const pInv = await Investment.create({ userId: dn3._id, packageId: 'pro', packageName: 'Pro', tier: 3, amount: 250000, dailyRoiRate: 0.0045, dailyRoiAmount: 1125, status: 'pending' });
    const r3 = await Promise.all([
      runWorker(['approve_inv', String(pInv._id), String(adm._id)]),
      runWorker(['approve_inv', String(pInv._id), String(adm._id)])
    ]);
    const w3 = await Wallet.findOne({ userId: up3._id, type: 'REFERRAL' });
    console.log('MP Test 3 (Simultaneous approveInvestment across 2 OS processes):', { uplineBonusBalance: w3?.balance, workers: r3.map(x => x.out) });

    // Test 4: Simultaneous reversal + new credit across 2 OS processes
    const u4 = await User.create({
      name: 'MP Rev User',
      email: `${tag}_u4@test.local`,
      password: 'TestPassword123!',
      referralCode: `${tag}_U4`,
      status: 'active',
      activeInvestedAmount: 100000
    });
    userIds.push(u4._id);
    await Investment.create({
      userId: u4._id, packageId: 'basic', packageName: 'Basic', tier: 2, amount: 100000,
      dailyRoiRate: 0.0045, dailyRoiAmount: 450, status: 'confirmed'
    });
    const baseTx = await ledgerService.credit({ userId: u4._id, walletType: 'roi', amount: 290000, type: 'roi_credit', description: 'Pre-fill 290k' });
    const r4 = await Promise.all([
      runWorker(['reverse_tx', String(baseTx.transaction._id), String(adm._id)]),
      runWorker(['credit', String(u4._id), 'roi', '20000', 'roi_credit'])
    ]);
    const s4 = await getIncomeCapSummary(u4._id);
    console.log('MP Test 4 (Simultaneous reversal + new credit across 2 OS processes):', { totalIncomeReceived: s4.totalIncomeReceived, maxIncomeLimit: s4.maxIncomeLimit, status: s4.incomeStatus, workers: r4.map(x => x.out) });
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

main().catch((err) => {
  console.error('Multi-proc test crashed:', err);
  process.exit(1);
});
