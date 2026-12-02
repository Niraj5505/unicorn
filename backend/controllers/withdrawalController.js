const Withdrawal = require('../models/Withdrawal');
const User = require('../models/User');
const AuditLog = require('../models/AuditLog');
const ledgerService = require('../services/ledgerService');
const { sendWithdrawalOtpEmail } = require('../services/emailService');
const ApiError = require('../utils/ApiError');
const { isKycApproved } = require('../utils/kycStatus');
const crypto = require('crypto');
const speakeasy = require('speakeasy');
const { ethers } = require('ethers');

const MIN_WITHDRAWAL_INR = 500;
const MAX_WITHDRAWAL_INR = 5000000;
const UPI_REGEX = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z]{2,64}$/;

const SUPPORTED_CRYPTO_NETWORKS = {
  'BNB Smart Chain': {
    chainId: 56,
    currency: 'USDT',
    symbol: 'USDT (BEP-20)',
    networkFeeInr: 50,
    feeLabel: '0.50 USDT (₹50)'
  },
  'Ethereum': {
    chainId: 1,
    currency: 'USDT',
    symbol: 'USDT (ERC-20)',
    networkFeeInr: 300,
    feeLabel: '3.00 USDT (₹300)'
  },
  'Polygon': {
    chainId: 137,
    currency: 'USDT',
    symbol: 'USDT (Polygon)',
    networkFeeInr: 20,
    feeLabel: '0.20 USDT (₹20)'
  }
};

exports.SUPPORTED_CRYPTO_NETWORKS = SUPPORTED_CRYPTO_NETWORKS;

// 1. Request Time-Limited 2FA OTP for Withdrawal
exports.requestWithdrawalOtp = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id);
    if (!isKycApproved(user)) {
      return next(new ApiError(403, 'Complete your KYC verification to unlock withdrawals.'));
    }

    // Generate cryptographically secure 6-digit OTP & store SHA-256 hash
    const otp = crypto.randomInt(100000, 1000000).toString();
    const hashedOtp = crypto.createHash('sha256').update(otp).digest('hex');

    user.twoFactorOtp = hashedOtp;
    user.twoFactorOtpExpires = Date.now() + 10 * 60 * 1000; // 10 minutes
    user.twoFactorOtpAttempts = 0;
    await user.save();

    await sendWithdrawalOtpEmail(user.email, otp);

    res.json({
      success: true,
      message: `A 6-digit security code has been sent to your registered email (${user.email}).`,
      ...(process.env.NODE_ENV === 'development' && !process.env.SMTP_USER ? { previewOtp: otp } : {})
    });
  } catch (error) {
    next(error);
  }
};

// 2. Verify Withdrawal OTP / TOTP (required only at withdrawal)
exports.verifyWithdrawalOtp = async (req, res, next) => {
  try {
    const { otp, code } = req.body;
    const tokenToVerify = String(otp || code || '').trim();

    if (!tokenToVerify) {
      return next(new ApiError(400, 'Security OTP or TOTP code is required.'));
    }

    const user = await User.findById(req.user._id);
    if (!isKycApproved(user)) {
      return next(new ApiError(403, 'Complete your KYC verification to unlock withdrawals.'));
    }
    let isValid = false;

    // Check TOTP against user's secret or the default setup secret shown in ProfilePage
    const secretsToCheck = [user.twoFactorSecret, 'JBSWY3DPEHPK3PXP'].filter(Boolean);
    for (const secret of secretsToCheck) {
      if (speakeasy.totp.verify({ secret, encoding: 'base32', token: tokenToVerify, window: 2 })) {
        isValid = true;
        break;
      }
    }

    // Check email OTP fallback (hashed, time-limited, attempt-limited, single-use)
    if (!isValid && user.twoFactorOtp) {
      if ((user.twoFactorOtpAttempts || 0) >= 5) {
        return next(new ApiError(429, 'Too many invalid 2FA attempts. Please request a new email code.'));
      }
      const hashedOtp = crypto.createHash('sha256').update(tokenToVerify).digest('hex');
      if (user.twoFactorOtp === hashedOtp && user.twoFactorOtpExpires > Date.now()) {
        isValid = true;
      } else {
        user.twoFactorOtpAttempts = (user.twoFactorOtpAttempts || 0) + 1;
        await user.save();
      }
    }

    if (!isValid) {
      return next(new ApiError(400, 'Invalid or expired 2FA verification code.'));
    }

    // Mark 2FA verified and invalidate used OTP
    user.twoFactorVerifiedAt = new Date();
    user.twoFactorOtp = null;
    user.twoFactorOtpExpires = null;
    user.twoFactorOtpAttempts = 0;
    await user.save();

    res.json({
      success: true,
      message: '2FA code verified. You may now complete your withdrawal.'
    });
  } catch (error) {
    next(error);
  }
};

// 3. Submit Main Wallet Withdrawal Request (UPI or MetaMask; atomically reserves balance)
exports.submitWithdrawal = async (req, res, next) => {
  try {
    const withdrawingUser = await User.findById(req.user._id).select('kycStatus kycVerified');
    if (!isKycApproved(withdrawingUser)) {
      return next(new ApiError(403, 'Complete your KYC verification to unlock withdrawals.'));
    }

    const {
      amount,
      walletSource,
      fromWallet,
      withdrawalMethod,
      payoutMethod,
      paymentMethod,
      upiId,
      walletAddress,
      destinationAddress,
      network,
      currency,
      signature,
      signatureMessage,
      otp
    } = req.body;

    const numAmount = Math.round(Number(amount));
    const effectiveWalletSource = String(walletSource || fromWallet || 'main').toLowerCase();

    // Business Rule 1 & 2: All external withdrawals must originate from Main Wallet
    if (effectiveWalletSource !== 'main') {
      return next(new ApiError(400, 'External withdrawals must originate from the Main Wallet. Please transfer ROI or Referral earnings to your Main Wallet first.'));
    }

    // Min & max withdrawal limits
    if (!numAmount || isNaN(numAmount) || numAmount < MIN_WITHDRAWAL_INR) {
      return next(new ApiError(400, `Minimum withdrawal amount is ₹${MIN_WITHDRAWAL_INR.toLocaleString('en-IN')}.`));
    }
    if (numAmount > MAX_WITHDRAWAL_INR) {
      return next(new ApiError(400, `Maximum withdrawal amount per request is ₹${MAX_WITHDRAWAL_INR.toLocaleString('en-IN')}.`));
    }

    // Determine withdrawal method (UPI | CRYPTO)
    const rawMethod = String(withdrawalMethod || payoutMethod || paymentMethod || 'UPI').toLowerCase();
    const normalizedMethod = (rawMethod.includes('metamask') || rawMethod.includes('crypto') || rawMethod.includes('usdt'))
      ? 'CRYPTO'
      : 'UPI';

    let cleanUpiId = '';
    let cleanWalletAddress = '';
    let effectiveNetwork = '';
    let effectiveCurrency = 'INR';
    let networkFee = 0;
    let netAmount = numAmount;
    let effectivePayoutMethod = 'INR (UPI)';
    let finalDestination = '';

    if (normalizedMethod === 'UPI') {
      cleanUpiId = String(upiId || destinationAddress || '').trim();
      if (!UPI_REGEX.test(cleanUpiId)) {
        return next(new ApiError(400, 'Please enter a valid UPI ID (e.g. name@bank).'));
      }
      effectiveCurrency = 'INR';
      effectivePayoutMethod = 'INR (UPI)';
      finalDestination = cleanUpiId;
    } else {
      cleanWalletAddress = String(walletAddress || destinationAddress || '').trim();
      if (!ethers.isAddress(cleanWalletAddress)) {
        return next(new ApiError(400, 'Please enter a valid receiving wallet address (0x...).'));
      }

      effectiveNetwork = String(network || 'BNB Smart Chain').trim();
      const networkCfg = SUPPORTED_CRYPTO_NETWORKS[effectiveNetwork];
      if (!networkCfg) {
        return next(new ApiError(400, `Unsupported blockchain network. Supported: ${Object.keys(SUPPORTED_CRYPTO_NETWORKS).join(', ')}.`));
      }

      effectiveCurrency = currency && ['USDT', 'ETH', 'BNB', 'MATIC'].includes(String(currency).toUpperCase())
        ? String(currency).toUpperCase()
        : networkCfg.currency;
      networkFee = networkCfg.networkFeeInr;
      if (numAmount <= networkFee) {
        return next(new ApiError(400, `Withdrawal amount must exceed the ${effectiveNetwork} network fee (₹${networkFee}).`));
      }
      netAmount = numAmount - networkFee;
      effectivePayoutMethod = 'Crypto (USDT)';
      finalDestination = cleanWalletAddress;
    }

    // Check 2FA OTP verification: either recently verified or provided inline
    const user = await User.findById(req.user._id);
    let is2FAValid = false;
    let usedEmailOtp = false;
    const cleanOtp = String(otp || '').trim();

    if (cleanOtp) {
      const hashedOtp = crypto.createHash('sha256').update(cleanOtp).digest('hex');
      if (user.twoFactorOtp && (user.twoFactorOtpAttempts || 0) >= 5) {
        return next(new ApiError(429, 'Too many invalid 2FA attempts. Please request a new email code.'));
      }
      if (user.twoFactorOtp === hashedOtp && user.twoFactorOtpExpires > Date.now()) {
        is2FAValid = true;
        usedEmailOtp = true;
      } else {
        const secretsToCheck = [user.twoFactorSecret, 'JBSWY3DPEHPK3PXP'].filter(Boolean);
        for (const secret of secretsToCheck) {
          if (speakeasy.totp.verify({ secret, encoding: 'base32', token: cleanOtp, window: 2 })) {
            is2FAValid = true;
            break;
          }
        }
        if (!is2FAValid && user.twoFactorOtp) {
          user.twoFactorOtpAttempts = (user.twoFactorOtpAttempts || 0) + 1;
          await user.save();
        }
      }
    } else if (user.twoFactorVerifiedAt && (Date.now() - user.twoFactorVerifiedAt.getTime()) < 10 * 60 * 1000) {
      is2FAValid = true;
    }

    if (!is2FAValid) {
      return next(new ApiError(400, '2FA verification required before withdrawal. Please enter a valid 2FA code.'));
    }

    if (usedEmailOtp) {
      user.twoFactorOtp = null;
      user.twoFactorOtpExpires = null;
      user.twoFactorOtpAttempts = 0;
      await user.save();
    }

    // Duplicate withdrawal request guard (prevent accidental double-submit within 30s)
    const duplicateWindow = new Date(Date.now() - 30 * 1000);
    const existingDuplicate = await Withdrawal.findOne({
      userId: req.user._id,
      withdrawalMethod: normalizedMethod,
      amount: numAmount,
      destinationAddress: finalDestination,
      status: { $in: ['pending', 'processing'] },
      createdAt: { $gte: duplicateWindow }
    });
    if (existingDuplicate) {
      return next(new ApiError(409, 'Duplicate withdrawal request detected. Please wait for your pending request to process.'));
    }

    // Atomically reserve funds on Main Wallet (deducts from withdrawable balance & moves to reservedWithdrawal)
    await ledgerService.reserveForWithdrawal(req.user._id, 'main', numAmount);

    const withdrawal = await Withdrawal.create({
      userId: req.user._id,
      withdrawalMethod: normalizedMethod,
      amount: numAmount,
      currency: effectiveCurrency,
      upiId: cleanUpiId,
      walletAddress: cleanWalletAddress,
      walletSource: 'main',
      payoutMethod: effectivePayoutMethod,
      destinationAddress: finalDestination,
      network: effectiveNetwork,
      networkFee,
      feeAmount: networkFee,
      netAmount,
      status: 'pending',
      twoFactorVerified: true
    });

    res.status(201).json({
      success: true,
      message: `${normalizedMethod === 'UPI' ? 'UPI' : 'Crypto'} withdrawal request of ₹${numAmount.toLocaleString('en-IN')} submitted and reserved from Main Wallet.`,
      withdrawal
    });
  } catch (error) {
    next(error);
  }
};

// 4. Get User's Own Withdrawals
exports.getMyWithdrawals = async (req, res, next) => {
  try {
    const withdrawals = await Withdrawal.find({ userId: req.user._id }).sort({ createdAt: -1 });
    res.json({
      success: true,
      withdrawals
    });
  } catch (error) {
    next(error);
  }
};

// 4b. Get Withdrawal by ID
exports.getWithdrawalById = async (req, res, next) => {
  try {
    const withdrawal = await Withdrawal.findById(req.params.id);
    if (!withdrawal) {
      return next(new ApiError(404, 'Withdrawal request not found.'));
    }
    // Only allow owner or admin
    if (String(withdrawal.userId) !== String(req.user._id) && req.user.role !== 'admin' && req.user.role !== 'ADMIN') {
      return next(new ApiError(403, 'Unauthorized access to this withdrawal.'));
    }
    res.json({
      success: true,
      withdrawal
    });
  } catch (error) {
    next(error);
  }
};

// 5. Admin: Get All Withdrawals
exports.getAllWithdrawals = async (req, res, next) => {
  try {
    const withdrawals = await Withdrawal.find().populate('userId', 'name email referralCode').sort({ createdAt: -1 });
    res.json({
      success: true,
      withdrawals
    });
  } catch (error) {
    next(error);
  }
};

// 6. Admin: Approve Withdrawal
exports.approveWithdrawal = async (req, res, next) => {
  try {
    const { adminNotes, txHash, transactionHash } = req.body || {};
    const withdrawal = await Withdrawal.findById(req.params.id);

    if (!withdrawal) {
      return next(new ApiError(404, 'Withdrawal request not found.'));
    }
    const currentStatus = String(withdrawal.status || '').toLowerCase();
    if (!['pending', 'processing'].includes(currentStatus)) {
      return next(new ApiError(400, `Withdrawal is already ${withdrawal.status}.`));
    }

    const targetUser = await User.findById(withdrawal.userId).select('kycStatus kycVerified');
    if (!isKycApproved(targetUser)) {
      return next(new ApiError(403, 'Cannot process withdrawal: user KYC is not approved.'));
    }

    // Finalize payout deduction immediately on admin approval so balance & reservedWithdrawal update accurately
    await ledgerService.finalizeWithdrawal(withdrawal.userId, withdrawal.walletSource || 'main', withdrawal.amount);

    const finalTxRef = String(transactionHash || txHash || '').trim();
    withdrawal.status = 'completed';
    withdrawal.transactionHash = finalTxRef;
    withdrawal.txHash = finalTxRef;
    withdrawal.adminId = req.user._id;
    withdrawal.reviewedBy = req.user._id;
    withdrawal.adminNotes = adminNotes || 'Approved and settled by administrator';
    withdrawal.reviewedAt = new Date();
    await withdrawal.save();

    await AuditLog.create({
      performedBy: req.user._id,
      action: 'APPROVE_WITHDRAWAL',
      entityType: 'Withdrawal',
      entityId: withdrawal._id,
      details: {
        withdrawalMethod: withdrawal.withdrawalMethod,
        amount: withdrawal.amount,
        transactionHash: finalTxRef
      }
    });

    res.json({
      success: true,
      message: `Withdrawal of ₹${withdrawal.amount.toLocaleString('en-IN')} completed.`,
      withdrawal
    });
  } catch (error) {
    next(error);
  }
};

// 7. Admin: Reject Withdrawal (Releases reserved funds back to user wallet)
exports.rejectWithdrawal = async (req, res, next) => {
  try {
    const { adminNotes, rejectionReason, reviewNotes } = req.body || {};
    const withdrawal = await Withdrawal.findById(req.params.id);

    if (!withdrawal) {
      return next(new ApiError(404, 'Withdrawal request not found.'));
    }
    const currentStatus = String(withdrawal.status || '').toLowerCase();
    if (!['pending', 'processing'].includes(currentStatus)) {
      return next(new ApiError(400, `Withdrawal is already ${withdrawal.status}.`));
    }

    // Atomically release reserved funds back to the user's Main Wallet
    await ledgerService.releaseReservedWithdrawal(withdrawal.userId, withdrawal.walletSource || 'main', withdrawal.amount);

    const reason = String(rejectionReason || reviewNotes || adminNotes || 'Rejected by administrator').trim();
    withdrawal.status = 'rejected';
    withdrawal.rejectionReason = reason;
    withdrawal.adminNotes = reason;
    withdrawal.adminId = req.user._id;
    withdrawal.reviewedBy = req.user._id;
    withdrawal.reviewedAt = new Date();
    await withdrawal.save();

    await AuditLog.create({
      performedBy: req.user._id,
      action: 'REJECT_WITHDRAWAL',
      entityType: 'Withdrawal',
      entityId: withdrawal._id,
      details: { amount: withdrawal.amount, refunded: true, rejectionReason: reason }
    });

    res.json({
      success: true,
      message: `Withdrawal rejected. ₹${withdrawal.amount.toLocaleString('en-IN')} released back to user's Main Wallet.`,
      withdrawal
    });
  } catch (error) {
    next(error);
  }
};

// 8. Admin: Mark Processing (Moves pending withdrawal to processing)
exports.markProcessing = async (req, res, next) => {
  try {
    const { adminNotes } = req.body || {};
    const withdrawal = await Withdrawal.findById(req.params.id);

    if (!withdrawal) {
      return next(new ApiError(404, 'Withdrawal request not found.'));
    }
    if (String(withdrawal.status || '').toLowerCase() !== 'pending') {
      return next(new ApiError(400, `Only pending withdrawals can be marked processing (current: ${withdrawal.status}).`));
    }

    const targetUser = await User.findById(withdrawal.userId).select('kycStatus kycVerified');
    if (!isKycApproved(targetUser)) {
      return next(new ApiError(403, 'Cannot process withdrawal: user KYC is not approved.'));
    }

    withdrawal.status = 'processing';
    withdrawal.adminId = req.user._id;
    withdrawal.reviewedBy = req.user._id;
    if (adminNotes) withdrawal.adminNotes = adminNotes;
    withdrawal.reviewedAt = new Date();
    await withdrawal.save();

    res.json({
      success: true,
      message: 'Withdrawal marked as Processing.',
      withdrawal
    });
  } catch (error) {
    next(error);
  }
};

// 9. Admin: Mark Paid with TxHash (Finalizes and clears reserved balance)
exports.markPaid = async (req, res, next) => {
  try {
    const { txHash, transactionHash } = req.body || {};
    const withdrawal = await Withdrawal.findById(req.params.id);

    if (!withdrawal) {
      return next(new ApiError(404, 'Withdrawal request not found.'));
    }
    const currentStatus = String(withdrawal.status || '').toLowerCase();
    if (['paid', 'completed'].includes(currentStatus)) {
      return next(new ApiError(400, 'Withdrawal has already been marked as completed.'));
    }

    const targetUser = await User.findById(withdrawal.userId).select('kycStatus kycVerified');
    if (!isKycApproved(targetUser)) {
      return next(new ApiError(403, 'Cannot process withdrawal: user KYC is not approved.'));
    }

    // Finalize reserved funds only if not already finalized during approval
    if (['pending', 'processing'].includes(currentStatus)) {
      await ledgerService.finalizeWithdrawal(withdrawal.userId, withdrawal.walletSource || 'main', withdrawal.amount);
    }

    const finalTx = String(transactionHash || txHash || '').trim() || ('0x' + crypto.randomBytes(32).toString('hex'));
    withdrawal.status = 'completed';
    withdrawal.transactionHash = finalTx;
    withdrawal.txHash = finalTx;
    withdrawal.adminId = req.user._id;
    withdrawal.reviewedBy = req.user._id;
    withdrawal.reviewedAt = new Date();
    await withdrawal.save();

    res.json({
      success: true,
      message: `Withdrawal marked as completed. Reference: ${finalTx}`,
      withdrawal
    });
  } catch (error) {
    next(error);
  }
};

