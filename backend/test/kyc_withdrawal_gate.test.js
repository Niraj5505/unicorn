const path = require('path');
const dotenv = require('dotenv');
dotenv.config({ path: path.join(__dirname, '../.env') });

const mongoose = require('mongoose');
const { connectDB } = require('../config/database');
const User = require('../models/User');
const Wallet = require('../models/Wallet');
const Investment = require('../models/Investment');
const Withdrawal = require('../models/Withdrawal');
const Transaction = require('../models/Transaction');
const AuditLog = require('../models/AuditLog');
const ledgerService = require('../services/ledgerService');
const investmentController = require('../controllers/investmentController');
const withdrawalController = require('../controllers/withdrawalController');
const adminController = require('../controllers/adminController');
const userController = require('../controllers/userController');

function mockRes() {
  const res = { statusCode: 200, body: null };
  res.status = (c) => { res.statusCode = c; return res; };
  res.json = (b) => { res.body = b; return res; };
  return res;
}

async function runTests() {
  await connectDB();
  const tag = `KYC_${Date.now()}`;
  const results = [];
  const userIds = [];

  const record = (name, passed, info = '') => {
    results.push({ name, passed, info });
    console.log(`${passed ? '✅ PASS' : '❌ FAIL'} ${name}${info ? ` — ${info}` : ''}`);
  };

  try {
    const admin = await User.create({
      name: 'KYC Admin',
      email: `${tag}_adm@test.local`,
      password: 'TestPassword123!',
      referralCode: `${tag}_ADM`,
      role: 'admin',
      status: 'active',
      kycStatus: 'approved',
      kycVerified: true
    });
    const user = await User.create({
      name: 'KYC Investor',
      email: `${tag}_u1@test.local`,
      password: 'TestPassword123!',
      referralCode: `${tag}_U1`,
      role: 'user',
      status: 'active',
      kycStatus: 'not_submitted',
      kycVerified: false
    });
    userIds.push(admin._id, user._id);

    await Wallet.create([
      { userId: user._id, type: 'MAIN', balance: 50000, balanceINR: 50000, mainBalance: 50000 },
      { userId: user._id, type: 'INCOME', balance: 0, balanceINR: 0, incomeBalance: 0 }
    ]);

    // 1. Investment works without KYC (not_submitted)
    let invErr = null;
    const invRes = mockRes();
    await investmentController.createInvestment(
      { user, body: { packageId: 'starter', amount: 10000, walletSource: 'main' } },
      invRes,
      (e) => { invErr = e; }
    );
    record('1. Investment succeeds without KYC (not_submitted)', !invErr && invRes.body?.success === true, invErr?.message || `status=${invRes.body?.investment?.status}`);

    // 2. Test all 4 non-approved statuses block requestWithdrawalOtp & submitWithdrawal
    const blockedStatuses = ['not_submitted', 'pending', 'rejected', 'resubmission_required'];
    for (const st of blockedStatuses) {
      await User.findByIdAndUpdate(user._id, { kycStatus: st, kycVerified: false });
      let otpErr = null;
      await withdrawalController.requestWithdrawalOtp(
        { user: { _id: user._id } },
        mockRes(),
        (e) => { otpErr = e; }
      );
      let wdErr = null;
      await withdrawalController.submitWithdrawal(
        {
          user: { _id: user._id },
          body: { amount: 1000, walletSource: 'main', withdrawalMethod: 'UPI', upiId: 'test@upi', otp: '123456' }
        },
        mockRes(),
        (e) => { wdErr = e; }
      );
      record(
        `2. Withdrawal blocked (403) when kycStatus=${st}`,
        otpErr?.statusCode === 403 && wdErr?.statusCode === 403 && wdErr.message.includes('Complete your KYC verification to unlock withdrawals.'),
        `otpStatus=${otpErr?.statusCode}, wdStatus=${wdErr?.statusCode}`
      );
    }

    // 3. Submit KYC -> pending, Admin Request Resubmission -> resubmission_required, Admin Reject -> rejected, Admin Approve -> approved
    let subErr = null;
    const subRes = mockRes();
    await userController.submitKyc(
      { user: { _id: user._id }, body: { documentType: 'Aadhaar Card', documentId: '123456789012' } },
      subRes,
      (e) => { subErr = e; }
    );
    const afterSub = await User.findById(user._id);
    record('3a. submitKyc sets status=pending', !subErr && afterSub.kycStatus === 'pending', `status=${afterSub.kycStatus}`);

    const resubRes = mockRes();
    await adminController.requestKycResubmission(
      { params: { id: String(user._id) }, body: { reason: 'Blur photo' }, user: admin },
      resubRes,
      () => {}
    );
    const afterResub = await User.findById(user._id);
    const resubAudit = await AuditLog.findOne({ entityId: user._id, action: 'REQUEST_KYC_RESUBMISSION' });
    record('3b. Admin requestKycResubmission sets resubmission_required & logs AuditLog', afterResub.kycStatus === 'resubmission_required' && afterResub.kycRejectionReason === 'Blur photo' && Boolean(resubAudit));

    await adminController.rejectKyc(
      { params: { id: String(user._id) }, body: { reason: 'Invalid ID' }, user: admin },
      mockRes(),
      () => {}
    );
    const afterRej = await User.findById(user._id);
    record('3c. Admin rejectKyc sets rejected & logs reason', afterRej.kycStatus === 'rejected' && afterRej.kycRejectionReason === 'Invalid ID');

    await adminController.approveKyc(
      { params: { id: String(user._id) }, body: { notes: 'Verified OK' }, user: admin },
      mockRes(),
      () => {}
    );
    const afterApp = await User.findById(user._id);
    record('3d. Admin approveKyc sets approved, kycVerified=true & clears rejectionReason', afterApp.kycStatus === 'approved' && afterApp.kycVerified === true && afterApp.kycRejectionReason === null && Boolean(afterApp.kycVerifiedAt));

    // 4. Withdrawal succeeds for approved user (with recent 2FA verification)
    const speakeasy = require('speakeasy');
    const validTotp = speakeasy.totp({ secret: 'JBSWY3DPEHPK3PXP', encoding: 'base32' });
    await User.findByIdAndUpdate(user._id, { twoFactorVerifiedAt: new Date() });

    let okWdErr = null;
    const okWdRes = mockRes();
    await withdrawalController.submitWithdrawal(
      {
        user: { _id: user._id },
        body: { amount: 1000, walletSource: 'main', withdrawalMethod: 'UPI', upiId: 'investor@upi', otp: validTotp }
      },
      okWdRes,
      (e) => { okWdErr = e; }
    );
    record('4. Withdrawal succeeds when kycStatus=approved', !okWdErr && okWdRes.statusCode === 201 && okWdRes.body?.success === true, okWdErr?.message || `id=${okWdRes.body?.withdrawal?._id}`);

    // 5. Revalidation during admin processing blocks if KYC was revoked
    const wdId = okWdRes.body?.withdrawal?._id;
    await User.findByIdAndUpdate(user._id, { kycStatus: 'rejected', kycVerified: false });
    let revalErr = null;
    await withdrawalController.approveWithdrawal(
      { params: { id: String(wdId) }, body: {}, user: admin },
      mockRes(),
      (e) => { revalErr = e; }
    );
    record('5. Admin approveWithdrawal revalidates KYC & blocks if revoked (403)', revalErr?.statusCode === 403, `status=${revalErr?.statusCode}`);
  } finally {
    await Promise.all([
      Investment.deleteMany({ userId: { $in: userIds } }),
      Withdrawal.deleteMany({ userId: { $in: userIds } }),
      Transaction.deleteMany({ userId: { $in: userIds } }),
      Wallet.deleteMany({ userId: { $in: userIds } }),
      AuditLog.deleteMany({ entityId: { $in: userIds } }),
      User.deleteMany({ _id: { $in: userIds } })
    ]);
    await mongoose.disconnect();
  }

  const failed = results.filter(r => !r.passed).length;
  console.log(`\nKYC GATE SUITE SUMMARY: Total=${results.length}, Passed=${results.length - failed}, Failed=${failed}`);
  if (failed > 0) process.exit(1);
}

runTests().catch(err => {
  console.error('❌ Test crashed:', err);
  process.exit(1);
});
