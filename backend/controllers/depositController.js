const Deposit = require('../models/Deposit');
const AuditLog = require('../models/AuditLog');
const ledgerService = require('../services/ledgerService');
const { verifyUsdtDepositOnChain, PLATFORM_USDT_DEPOSIT_ADDRESS } = require('../services/blockchainService');
const ApiError = require('../utils/ApiError');

// 1. Submit Deposit Request (Supports both INR Manual & USDT Automated BEP-20)
exports.submitDeposit = async (req, res, next) => {
  try {
    const {
      amount,
      currency,
      paymentMethod,
      transactionReference,
      blockchainTxHash,
      evidence
    } = req.body;

    const numAmount = Number(amount);
    if (!numAmount || numAmount <= 0) {
      return next(new ApiError(400, 'Valid deposit amount is required.'));
    }
    if (numAmount < 100) {
      return next(new ApiError(400, 'Minimum deposit amount is ₹100 ($1 USDT).'));
    }

    const isUsdt = paymentMethod === 'USDT (BEP-20)' || currency === 'USDT' || paymentMethod === 'USDT';
    const ref = (transactionReference || blockchainTxHash || '').trim();

    if (!ref) {
      return next(new ApiError(400, isUsdt ? 'Blockchain TxHash is required for USDT deposit.' : 'Transaction reference/UTR number is required.'));
    }

    // Check duplicate transaction reference or txHash across all non-rejected/non-failed records
    const existing = await Deposit.findOne({
      $or: [
        { transactionReference: ref },
        { blockchainTxHash: ref }
      ],
      status: { $nin: ['rejected', 'failed', 'REJECTED', 'FAILED'] }
    });

    if (existing) {
      const isSameUser = String(existing.userId) === String(req.user._id);
      const isPending = String(existing.status || '').toLowerCase() === 'pending';
      const ageMs = existing.createdAt ? (Date.now() - new Date(existing.createdAt).getTime()) : Infinity;
      const isSameSubmission = isSameUser && isPending && Number(existing.amount) === numAmount && ageMs < 15000;

      // Only treat as idempotent retry if the exact same user accidentally double-clicked within 15 seconds
      if (isSameSubmission) {
        return res.status(200).json({
          success: true,
          status: 'pending',
          message: `Deposit request with reference ${ref} has already been received and is pending administrative review.`,
          deposit: existing
        });
      }

      return next(new ApiError(
        400,
        isUsdt
          ? 'This Blockchain TxHash has already been submitted. Please enter a unique TxHash.'
          : 'This UTR / Transaction Reference has already been submitted. Please enter a unique reference.'
      ));
    }

    const finalRef = ref;

    // Normalize paymentMethod for schema compatibility
    let normalizedMethod = paymentMethod || (isUsdt ? 'USDT (BEP-20)' : 'UPI');
    if (normalizedMethod === 'INR' || normalizedMethod === 'INR (UPI)') {
      normalizedMethod = 'UPI';
    }

    // ==========================================
    // WORKFLOW A: INR MANUAL REVIEW
    // ==========================================
    if (!isUsdt) {
      // INR deposit enters with PENDING status. Does NOT credit wallet.
      const deposit = await Deposit.create({
        userId: req.user._id,
        amount: numAmount,
        currency: currency || 'INR',
        paymentMethod: normalizedMethod,
        transactionReference: finalRef,
        evidence: evidence || '',
        status: 'pending',
        autoVerified: false
      });

      return res.status(201).json({
        success: true,
        status: 'pending',
        message: `INR Deposit request of ₹${numAmount.toLocaleString('en-IN')} submitted. Awaiting administrative verification.`,
        deposit
      });
    }

    // ==========================================
    // WORKFLOW B: USDT MANUAL REVIEW (ADMIN APPROVAL REQUIRED)
    // ==========================================
    const txHash = ref;

    const deposit = new Deposit({
      userId: req.user._id,
      amount: numAmount,
      currency: 'USDT',
      paymentMethod: 'USDT (BEP-20)',
      transactionReference: txHash,
      blockchainTxHash: txHash,
      destinationAddress: PLATFORM_USDT_DEPOSIT_ADDRESS,
      status: 'pending',
      autoVerified: false
    });

    await deposit.save();

    try {
      await AuditLog.create({
        performedBy: req.user._id,
        action: 'SUBMIT_USDT_DEPOSIT',
        entityType: 'Deposit',
        entityId: deposit._id,
        details: { txHash, amount: numAmount, status: 'pending' }
      });
    } catch (auditErr) {
      console.warn('[Deposit] AuditLog notice:', auditErr.message);
    }

    return res.status(201).json({
      success: true,
      status: 'pending',
      message: `USDT Deposit request of $${(numAmount / 100).toLocaleString('en-US')} (₹${numAmount.toLocaleString('en-IN')}) submitted. Awaiting administrative verification.`,
      deposit
    });
  } catch (error) {
    next(error);
  }
};

// 2. User/Admin: Recheck/Refresh USDT Deposit Blockchain Status
exports.checkUsdtDepositStatus = async (req, res, next) => {
  try {
    const deposit = await Deposit.findById(req.params.id);
    if (!deposit) {
      return next(new ApiError(404, 'Deposit record not found.'));
    }

    if (deposit.status === 'approved') {
      return res.json({
        success: true,
        status: 'approved',
        message: 'Deposit has already been verified and approved by admin.',
        deposit
      });
    }

    const verification = await verifyUsdtDepositOnChain(
      deposit.blockchainTxHash || deposit.transactionReference,
      deposit.destinationAddress || PLATFORM_USDT_DEPOSIT_ADDRESS
    );

    deposit.confirmations = verification.confirmations || deposit.confirmations;
    deposit.blockNumber = verification.blockNumber || deposit.blockNumber;
    deposit.verificationDetails = verification;

    if (verification.status === 'failed' || verification.status === 'rejected') {
      deposit.failureReason = verification.reason || '';
    }

    await deposit.save();

    res.json({
      success: true,
      status: deposit.status,
      message: `Deposit status: ${deposit.status}. Awaiting admin approval. Confirmations: ${deposit.confirmations || 0}.`,
      deposit
    });
  } catch (error) {
    next(error);
  }
};

// 3. Get User's Own Deposits
exports.getMyDeposits = async (req, res, next) => {
  try {
    const deposits = await Deposit.find({ userId: req.user._id }).sort({ createdAt: -1 });
    res.json({
      success: true,
      deposits
    });
  } catch (error) {
    next(error);
  }
};

// 4. Get Deposit by ID (Enforces ownership or admin role)
exports.getDepositById = async (req, res, next) => {
  try {
    if (!require('mongoose').Types.ObjectId.isValid(req.params.id)) {
      return next(new ApiError(400, 'Invalid deposit ID format.'));
    }
    const deposit = await Deposit.findById(req.params.id);
    if (!deposit) {
      return next(new ApiError(404, 'Deposit record not found.'));
    }
    if (String(deposit.userId) !== String(req.user._id) && req.user.role !== 'admin') {
      return next(new ApiError(403, 'Unauthorized access to this deposit record.'));
    }
    res.json({
      success: true,
      deposit
    });
  } catch (error) {
    next(error);
  }
};

// 5. Admin: Get All Deposits (Pending & Processed)
exports.getAllDeposits = async (req, res, next) => {
  try {
    const deposits = await Deposit.find().populate('userId', 'name email referralCode').sort({ createdAt: -1 });
    res.json({
      success: true,
      deposits
    });
  } catch (error) {
    next(error);
  }
};

// 6. Admin: Mark Under Review (INR Deposits)
exports.underReviewDeposit = async (req, res, next) => {
  try {
    const { reviewNotes } = req.body;
    const deposit = await Deposit.findById(req.params.id);
    if (!deposit) {
      return next(new ApiError(404, 'Deposit request not found.'));
    }

    if (deposit.status !== 'pending') {
      return next(new ApiError(400, `Deposit cannot be moved to review from status ${deposit.status}.`));
    }

    deposit.status = 'under_review';
    deposit.reviewedBy = req.user._id;
    deposit.reviewedAt = new Date();
    deposit.reviewNotes = reviewNotes || 'Under compliance review';
    await deposit.save();

    await AuditLog.create({
      performedBy: req.user._id,
      action: 'DEPOSIT_UNDER_REVIEW',
      entityType: 'Deposit',
      entityId: deposit._id,
      details: { reviewNotes: deposit.reviewNotes }
    });

    res.json({
      success: true,
      message: 'Deposit request is now under review.',
      deposit
    });
  } catch (error) {
    next(error);
  }
};

// 7. Admin: Approve Deposit (INR Manual Verification)
exports.approveDeposit = async (req, res, next) => {
  try {
    const { reviewNotes } = req.body || {};
    const deposit = await Deposit.findById(req.params.id);
    if (!deposit) {
      return next(new ApiError(404, 'Deposit request not found.'));
    }

    if (deposit.status === 'approved') {
      return next(new ApiError(400, 'Deposit is already approved. Duplicate credits are prevented.'));
    }

    const allowableStatuses = ['pending', 'under_review', 'detected', 'confirming'];
    const currentStatus = String(deposit.status || '').toLowerCase();
    if (!allowableStatuses.includes(currentStatus)) {
      return next(new ApiError(400, `Deposit cannot be approved from status ${deposit.status}.`));
    }

    // Atomically credit Main Wallet through double-entry ledger
    await ledgerService.credit({
      userId: deposit.userId,
      walletType: 'main',
      amount: deposit.amount,
      type: 'deposit',
      referenceId: String(deposit._id),
      description: `Deposit Approved · ${deposit.paymentMethod}`,
      subtitle: `Ref: ${(deposit.transactionReference || '').slice(0, 16)}... · Approved by Admin`,
      txHash: deposit.blockchainTxHash || deposit.transactionReference || ''
    });

    deposit.status = 'approved';
    deposit.reviewedBy = req.user._id;
    deposit.reviewedAt = new Date();
    deposit.reviewNotes = reviewNotes || 'Payment verified against bank statement/UTR';
    await deposit.save();

    await AuditLog.create({
      performedBy: req.user._id,
      action: 'APPROVE_DEPOSIT',
      entityType: 'Deposit',
      entityId: deposit._id,
      details: {
        amount: deposit.amount,
        userId: deposit.userId,
        reviewNotes: deposit.reviewNotes,
        transactionReference: deposit.transactionReference || ''
      }
    });

    res.json({
      success: true,
      message: `Deposit of ₹${deposit.amount.toLocaleString('en-IN')} approved and credited to Main Wallet.`,
      deposit
    });
  } catch (error) {
    next(error);
  }
};

// 8. Admin: Reject Deposit (INR Manual Review)
exports.rejectDeposit = async (req, res, next) => {
  try {
    const { reviewNotes } = req.body;
    const deposit = await Deposit.findById(req.params.id);
    if (!deposit) {
      return next(new ApiError(404, 'Deposit request not found.'));
    }

    if (deposit.status === 'approved') {
      return next(new ApiError(400, 'Approved deposits cannot be rejected. Please use an auditable financial adjustment.'));
    }

    deposit.status = 'rejected';
    deposit.reviewNotes = reviewNotes || 'Invalid or unverifiable payment reference/UTR';
    deposit.reviewedBy = req.user._id;
    deposit.reviewedAt = new Date();
    await deposit.save();

    await AuditLog.create({
      performedBy: req.user._id,
      action: 'REJECT_DEPOSIT',
      entityType: 'Deposit',
      entityId: deposit._id,
      details: {
        amount: deposit.amount,
        userId: deposit.userId,
        reviewNotes: deposit.reviewNotes,
        transactionReference: deposit.transactionReference
      }
    });

    res.json({
      success: true,
      message: `Deposit request of ₹${deposit.amount.toLocaleString('en-IN')} rejected.`,
      deposit
    });
  } catch (error) {
    next(error);
  }
};
