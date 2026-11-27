const assert = require('assert');
const mongoose = require('mongoose');
const { connectDB } = require('../config/database');
const User = require('../models/User');
const Investment = require('../models/Investment');
const Wallet = require('../models/Wallet');
const Reward = require('../models/Reward');
const Transaction = require('../models/Transaction');
const AuditLog = require('../models/AuditLog');
const {
  getUserBusinessVolumes,
  evaluateAndAwardRewards
} = require('../services/rewardService');

async function runTests() {
  const tag = `ranktest_${Date.now()}`;
  const createdUserIds = [];

  try {
    await connectDB();

    // Create chain: User A -> User B -> User C -> User E -> User F, and User A -> User D
    const userA = await User.create({
      name: 'Rank Test A',
      email: `${tag}_a@test.local`,
      password: 'TestPassword123!',
      referralCode: `${tag}_A`,
      status: 'active'
    });
    createdUserIds.push(userA._id);

    const userB = await User.create({
      name: 'Rank Test B',
      email: `${tag}_b@test.local`,
      password: 'TestPassword123!',
      referralCode: `${tag}_B`,
      referredBy: userA.referralCode,
      sponsorId: userA._id,
      status: 'active'
    });
    createdUserIds.push(userB._id);

    const userC = await User.create({
      name: 'Rank Test C',
      email: `${tag}_c@test.local`,
      password: 'TestPassword123!',
      referralCode: `${tag}_C`,
      referredBy: userB.referralCode,
      sponsorId: userB._id,
      status: 'active'
    });
    createdUserIds.push(userC._id);

    // 1. User B invests ₹1,00,000 (confirmed)
    const invB = await Investment.create({
      userId: userB._id,
      packageId: 'basic',
      packageName: 'Basic Growth',
      tier: 2,
      amount: 100000,
      dailyRoiRate: 0.0045,
      dailyRoiAmount: 450,
      status: 'confirmed'
    });
    await evaluateAndAwardRewards(userB, invB);

    // Pending & rejected investments must NOT count
    await Investment.create({
      userId: userB._id,
      packageId: 'pro',
      packageName: 'Pro Trader',
      tier: 3,
      amount: 500000,
      dailyRoiRate: 0.0045,
      dailyRoiAmount: 2250,
      status: 'pending'
    });
    await Investment.create({
      userId: userC._id,
      packageId: 'pro',
      packageName: 'Pro Trader',
      tier: 3,
      amount: 500000,
      dailyRoiRate: 0.0045,
      dailyRoiAmount: 2250,
      status: 'rejected'
    });

    // 2. User C invests ₹1,50,000 (confirmed)
    const invC = await Investment.create({
      userId: userC._id,
      packageId: 'basic',
      packageName: 'Basic Growth',
      tier: 2,
      amount: 150000,
      dailyRoiRate: 0.0045,
      dailyRoiAmount: 675,
      status: 'confirmed'
    });
    await evaluateAndAwardRewards(userC, invC);

    // Verify exact scenario for User A
    const volA1 = await getUserBusinessVolumes(userA._id, userA.referralCode);
    assert.strictEqual(volA1.personalVolume, 0, 'User A personal volume should be 0');
    assert.strictEqual(volA1.networkVolume, 250000, 'User A network volume should be ₹2,50,000');
    assert.strictEqual(volA1.totalBusiness, 250000, 'User A total business should be ₹2,50,000');

    const refWalletA1 = await Wallet.findOne({ userId: userA._id, type: 'REFERRAL' });
    assert(refWalletA1, 'User A Income/Referral wallet should exist');
    assert.strictEqual(refWalletA1.balance, 5000, 'User A should receive ₹5,000 in Income Wallet');

    const rewardsA1 = await Reward.find({ userId: userA._id, type: 'rank_bonus' });
    assert.strictEqual(rewardsA1.length, 1, 'User A should have 1 rank reward');
    assert.strictEqual(rewardsA1[0].targetVolume, 250000, 'Achieved rank target should be ₹2,50,000');

    // Idempotency check: re-running evaluation must NOT double credit
    await evaluateAndAwardRewards(userC, invC);
    const refWalletAIdem = await Wallet.findOne({ userId: userA._id, type: 'REFERRAL' });
    assert.strictEqual(refWalletAIdem.balance, 5000, 'Idempotency: balance must remain ₹5,000');

    // 3. Deeper levels + multiple branches + personal investment
    const userD = await User.create({
      name: 'Rank Test D',
      email: `${tag}_d@test.local`,
      password: 'TestPassword123!',
      referralCode: `${tag}_D`,
      referredBy: userA.referralCode,
      sponsorId: userA._id,
      status: 'active'
    });
    createdUserIds.push(userD._id);

    const userE = await User.create({
      name: 'Rank Test E',
      email: `${tag}_e@test.local`,
      password: 'TestPassword123!',
      referralCode: `${tag}_E`,
      referredBy: userC.referralCode,
      sponsorId: userC._id,
      status: 'active'
    });
    createdUserIds.push(userE._id);

    const userF = await User.create({
      name: 'Rank Test F',
      email: `${tag}_f@test.local`,
      password: 'TestPassword123!',
      referralCode: `${tag}_F`,
      referredBy: userE.referralCode,
      sponsorId: userE._id,
      status: 'active'
    });
    createdUserIds.push(userF._id);

    const invD = await Investment.create({ userId: userD._id, packageId: 'basic', packageName: 'Basic Growth', tier: 2, amount: 100000, dailyRoiRate: 0.0045, dailyRoiAmount: 450, status: 'confirmed' });
    await evaluateAndAwardRewards(userD, invD);

    const invE = await Investment.create({ userId: userE._id, packageId: 'basic', packageName: 'Basic Growth', tier: 2, amount: 100000, dailyRoiRate: 0.0045, dailyRoiAmount: 450, status: 'confirmed' });
    await evaluateAndAwardRewards(userE, invE);

    const invF = await Investment.create({ userId: userF._id, packageId: 'basic', packageName: 'Basic Growth', tier: 2, amount: 50000, dailyRoiRate: 0.0045, dailyRoiAmount: 225, status: 'confirmed' });
    await evaluateAndAwardRewards(userF, invF);

    const invA = await Investment.create({ userId: userA._id, packageId: 'basic', packageName: 'Basic Growth', tier: 2, amount: 50000, dailyRoiRate: 0.0045, dailyRoiAmount: 225, status: 'confirmed' });
    await evaluateAndAwardRewards(userA, invA);

    const volA2 = await getUserBusinessVolumes(userA._id, userA.referralCode);
    assert.strictEqual(volA2.personalVolume, 50000, 'User A personal volume should be ₹50,000');
    assert.strictEqual(volA2.networkVolume, 500000, 'User A network volume across L1-L4 should be ₹5,00,000');
    assert.strictEqual(volA2.totalBusiness, 550000, 'User A total business should be ₹5,50,000');

    const refWalletA2 = await Wallet.findOne({ userId: userA._id, type: 'REFERRAL' });
    assert.strictEqual(refWalletA2.balance, 16000, 'User A should have ₹5,000 + ₹11,000 = ₹16,000 in Income Wallet');

    console.log('✅ ALL RANK NETWORK BUSINESS TESTS PASSED!');
    console.log('   - Exact scenario (A -> B ₹1L -> C ₹1.5L): Total = ₹2,50,000, Bonus = ₹5,000');
    console.log('   - Deep multi-level + personal (L1-L4 + personal ₹50k): Total = ₹5,50,000, Total Bonus = ₹16,000');
    console.log('   - Pending/rejected excluded & idempotency verified');
  } finally {
    if (createdUserIds.length > 0) {
      await Promise.all([
        Investment.deleteMany({ userId: { $in: createdUserIds } }),
        Wallet.deleteMany({ userId: { $in: createdUserIds } }),
        Reward.deleteMany({ userId: { $in: createdUserIds } }),
        Transaction.deleteMany({ userId: { $in: createdUserIds } }),
        AuditLog.deleteMany({ 'details.userId': { $in: createdUserIds } }),
        User.deleteMany({ _id: { $in: createdUserIds } })
      ]);
    }
    await mongoose.disconnect();
  }
}

runTests().catch(err => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
