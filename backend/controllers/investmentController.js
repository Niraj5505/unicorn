const Investment = require('../models/Investment');
const Package = require('../models/Package');
const User = require('../models/User');
const ledgerService = require('../services/ledgerService');
const { evaluateAndAwardRewards } = require('../services/rewardService');
const ApiError = require('../utils/ApiError');

const mongoose = require('mongoose');

// 1. Create / Activate Investment Package
exports.createInvestment = async (req, res, next) => {
  try {
    const { packageId, amount: requestedAmount, paymentMethod, transactionReference } = req.body || {};

    let pkg = null;
    if (packageId && mongoose.Types.ObjectId.isValid(packageId)) {
      pkg = await Package.findById(packageId);
    }
    if (!pkg && packageId) {
      pkg = await Package.findOne({
        $or: [
          { id: packageId },
          { tier: Number(packageId) || -1 }
        ]
      });
    }
    if (!pkg || pkg.status !== 'active') {
      return next(new ApiError(404, 'Selected investment package is not active or not found.'));
    }

    const minAmount = Number(pkg.amount);
    const parsedAmount = (requestedAmount !== undefined && requestedAmount !== null && !isNaN(Number(requestedAmount)) && Number(requestedAmount) > 0)
      ? Number(requestedAmount)
      : minAmount;

    if (parsedAmount < minAmount) {
      return next(new ApiError(400, `Minimum investment for ${pkg.name} is ₹${minAmount.toLocaleString('en-IN')}.`));
    }

    const cost = parsedAmount;
    const dailyRoiAmount = Math.round(cost * (pkg.dailyRoiRate || 0.0045));

    const isRoi = (req.body?.walletSource === 'roi' || req.body?.sourceWallet === 'roi' || req.body?.paymentMethod === 'roi_wallet');
    const chosenWallet = isRoi ? 'roi' : 'main';

    // Atomically debit chosen Wallet through ledger service (fails if balance is insufficient)
    await ledgerService.debit({
      userId: req.user._id,
      walletType: chosenWallet,
      amount: cost,
      type: 'invest',
      referenceId: pkg.id,
      description: `Package Activation · ${pkg.name}`,
      subtitle: `Tier ${pkg.tier} (₹${cost.toLocaleString('en-IN')}) via ${isRoi ? 'ROI Wallet' : 'Main Deposit Wallet'}`
    });

    // Create Investment record with pending status (Awaiting Admin Approval)
    const investment = await Investment.create({
      userId: req.user._id,
      packageId: pkg.id,
      packageName: pkg.name,
      tier: pkg.tier,
      amount: cost,
      dailyRoiRate: pkg.dailyRoiRate,
      dailyRoiAmount,
      bonusUnc: pkg.bonusUnc,
      status: 'pending',
      paymentMethod: isRoi ? 'roi_wallet' : (paymentMethod || 'main_wallet'),
      transactionReference: transactionReference || '',
      startDate: new Date()
    });

    res.status(201).json({
      success: true,
      message: `Package activation request for ${pkg.name} (₹${cost.toLocaleString('en-IN')}) submitted. Awaiting administrative approval.`,
      investment
    });
  } catch (error) {
    next(error);
  }
};

// 2. Admin: Approve Investment
exports.approveInvestment = async (req, res, next) => {
  try {
    const { reviewNotes } = req.body || {};
    const investment = await Investment.findById(req.params.id);
    if (!investment) {
      return next(new ApiError(404, 'Investment request not found.'));
    }

    if (investment.status === 'confirmed' || investment.status === 'active' || investment.status === 'ACTIVE') {
      return next(new ApiError(400, 'Investment is already approved and active.'));
    }

    if (investment.status !== 'pending') {
      return next(new ApiError(400, `Investment cannot be approved from status ${investment.status}.`));
    }

    investment.status = 'confirmed';
    investment.startDate = new Date();
    await investment.save();

    // Explicitly record referral activation and active invested volume on user
    try {
      await User.findByIdAndUpdate(investment.userId, {
        $inc: { activeInvestedAmount: investment.amount },
        $set: { isReferralActivated: true }
      });
      const updatedUser = await User.findById(investment.userId);
      if (updatedUser) {
        await evaluateAndAwardRewards(updatedUser);
      }
    } catch (uErr) {
      console.warn('[Investment User Update Notice]:', uErr.message);
    }

    // Credit bonus UNC tokens (BEP-20) proportionally
    const cost = investment.amount;
    const bonusUnc = investment.bonusUnc > 0
      ? Math.round(cost / 100)
      : Math.round(cost / 100);

    if (bonusUnc > 0) {
      try {
        await ledgerService.credit({
          userId: investment.userId,
          walletType: 'unc',
          amount: bonusUnc,
          type: 'roi_credit',
          description: `Bonus UNC Tokens · ${investment.packageName}`,
          subtitle: `Tier ${investment.tier} Welcome Reward`
        });
      } catch (lErr) {
        console.warn('[Bonus UNC Ledger Notice]:', lErr.message);
      }
    }

    res.json({
      success: true,
      message: `Investment in ${investment.packageName} (₹${investment.amount.toLocaleString('en-IN')}) approved and activated!`,
      investment
    });
  } catch (error) {
    next(error);
  }
};

// 3. Admin: Reject Investment
exports.rejectInvestment = async (req, res, next) => {
  try {
    const { reviewNotes } = req.body || {};
    const investment = await Investment.findById(req.params.id);
    if (!investment) {
      return next(new ApiError(404, 'Investment request not found.'));
    }

    if (investment.status === 'confirmed' || investment.status === 'active') {
      return next(new ApiError(400, 'Approved investments cannot be rejected directly.'));
    }

    investment.status = 'rejected';
    await investment.save();

    // Refund reserved funds back to user wallet
    const chosenWallet = investment.paymentMethod === 'roi_wallet' ? 'roi' : 'main';
    await ledgerService.credit({
      userId: investment.userId,
      walletType: chosenWallet,
      amount: investment.amount,
      type: 'refund',
      referenceId: String(investment._id),
      description: `Investment Request Rejected Refund · ${investment.packageName}`,
      subtitle: reviewNotes || 'Package activation rejected by administrator'
    });

    res.json({
      success: true,
      message: `Investment request rejected and ₹${investment.amount.toLocaleString('en-IN')} refunded to user's wallet.`,
      investment
    });
  } catch (error) {
    next(error);
  }
};

// 2. Get User Investments
exports.getMyInvestments = async (req, res, next) => {
  try {
    const investments = await Investment.find({ userId: req.user._id }).sort({ createdAt: -1 });
    res.json({
      success: true,
      investments
    });
  } catch (error) {
    next(error);
  }
};

// 2b. Get Investment by ID
exports.getInvestmentById = async (req, res, next) => {
  try {
    const investment = await Investment.findById(req.params.id);
    if (!investment) {
      return next(new ApiError(404, 'Investment not found.'));
    }
    res.json({
      success: true,
      investment
    });
  } catch (error) {
    next(error);
  }
};

// 3. Admin: Get All Platform Investments
exports.getAllInvestments = async (req, res, next) => {
  try {
    const investments = await Investment.find().populate('userId', 'name email referralCode').sort({ createdAt: -1 });
    res.json({
      success: true,
      investments
    });
  } catch (error) {
    next(error);
  }
};

