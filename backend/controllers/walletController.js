const mongoose = require('mongoose');
const User = require('../models/User');
const ledgerService = require('../services/ledgerService');
const Wallet = require('../models/Wallet');
const Transaction = require('../models/Transaction');
const Deposit = require('../models/Deposit');
const Withdrawal = require('../models/Withdrawal');
const ApiError = require('../utils/ApiError');
const depositController = require('./depositController');
const withdrawalController = require('./withdrawalController');

// 1. Get Wallet Balances (Data for Frontend & API)
exports.getWalletBalances = async (req, res, next) => {
  try {
    const wallet = await ledgerService.getOrCreateWallet(req.user._id);
    const wallets = await Wallet.find({ userId: req.user._id });

    res.json({
      success: true,
      balances: {
        main: wallet.mainBalance,
        income: wallet.incomeBalance,
        roi: wallet.incomeBalance,
        referral: 0,
        unc: wallet.uncBalance,
        reserved: wallet.reservedWithdrawal,
        mainBalance: wallet.mainBalance,
        incomeBalance: wallet.incomeBalance,
        roiBalance: wallet.incomeBalance,
        referralBalance: 0,
        uncBalance: wallet.uncBalance
      },
      wallets
    });
  } catch (error) {
    next(error);
  }
};

// 2. Get All Wallets for User
exports.getWallets = async (req, res, next) => {
  try {
    let wallets = await Wallet.find({ userId: req.user._id });
    if (!wallets || wallets.length === 0) {
      await ledgerService.getOrCreateWallet(req.user._id);
      wallets = await Wallet.find({ userId: req.user._id });
    }
    res.json({
      success: true,
      wallets
    });
  } catch (error) {
    next(error);
  }
};

// 3. Get Wallet Summary
exports.getWalletsSummary = async (req, res, next) => {
  try {
    const wallet = await ledgerService.getOrCreateWallet(req.user._id);
    const deposits = await Deposit.aggregate([
      { $match: { userId: req.user._id, status: 'approved' } },
      { $group: { _id: null, total: { $sum: '$amount' } } }
    ]);
    const withdrawals = await Withdrawal.aggregate([
      { $match: { userId: req.user._id, status: { $in: ['approved', 'paid', 'COMPLETED'] } } },
      { $group: { _id: null, total: { $sum: '$amount' } } }
    ]);

    res.json({
      success: true,
      data: {
        balances: {
          main: wallet.mainBalance,
          roi: wallet.roiBalance,
          referral: wallet.referralBalance,
          unc: wallet.uncBalance,
          reserved: wallet.reservedWithdrawal
        },
        totalDeposited: deposits[0] ? deposits[0].total : 0,
        totalWithdrawn: withdrawals[0] ? withdrawals[0].total : 0
      }
    });
  } catch (error) {
    next(error);
  }
};

// 4. Get Transactions by Wallet Type
exports.getWalletTransactions = async (req, res, next) => {
  try {
    const { type } = req.params;
    const normalizedType = (type || 'main').toLowerCase();

    const transactions = await Transaction.find({
      userId: req.user._id,
      walletType: { $in: [normalizedType, normalizedType.toUpperCase()] }
    }).sort({ createdAt: -1 });

    res.json({
      success: true,
      walletType: normalizedType,
      transactions
    });
  } catch (error) {
    next(error);
  }
};

// 5. Transfer between Wallets (ROI/Referral -> Main or Referral -> ROI)
exports.transferToMainWallet = async (req, res, next) => {
  try {
    const { fromWallet, sourceWallet, toWallet, amount } = req.body;
    const numAmount = Number(amount);

    if (!numAmount || numAmount <= 0) {
      return next(new ApiError(400, 'Please enter a valid transfer amount greater than 0.'));
    }

    const rawFrom = String(fromWallet || sourceWallet || 'income').toLowerCase();
    const isIncomeSource = rawFrom.includes('inc') || rawFrom.includes('ref') || rawFrom.includes('roi');
    const source = isIncomeSource ? 'income' : '';

    if (!source) {
      return next(new ApiError(400, 'Source wallet must be Income Wallet.'));
    }

    const target = 'main';

    if (source === target) {
      return next(new ApiError(400, 'Source and destination wallets must be different.'));
    }

    // Debit source wallet (enforces strict overdraft check in ledgerService)
    await ledgerService.debit({
      userId: req.user._id,
      walletType: source,
      amount: numAmount,
      type: 'transfer',
      description: `Transfer to ${target.toUpperCase()} Wallet`,
      subtitle: `From ${source.toUpperCase()} Wallet (0% Gas Fee)`
    });

    // Credit Target Wallet
    await ledgerService.credit({
      userId: req.user._id,
      walletType: target,
      amount: numAmount,
      type: 'transfer',
      description: `Internal Transfer In`,
      subtitle: `Received from ${source.toUpperCase()} Wallet`
    });

    res.json({
      success: true,
      message: `Successfully transferred ₹${numAmount.toLocaleString('en-IN')} to ${target.toUpperCase()} Wallet!`
    });
  } catch (error) {
    next(error);
  }
};

// 6. Peer-to-Peer Transfer: Send Main Wallet funds to another user by User ID, Referral Code, or Email
exports.transferToUser = async (req, res, next) => {
  try {
    const { recipientId, recipient, amount, remarks } = req.body;
    const targetQuery = (recipientId || recipient || '').trim();
    const numAmount = Math.round(Number(amount));

    if (!targetQuery) {
      return next(new ApiError(400, 'Recipient User ID, Referral Code, or Email is required.'));
    }

    if (!numAmount || numAmount <= 0) {
      return next(new ApiError(400, 'Please enter a valid transfer amount greater than ₹0.'));
    }

    // Lookup recipient user
    const recipientUser = await User.findOne({
      $or: [
        { _id: mongoose.isValidObjectId(targetQuery) ? targetQuery : null },
        { referralCode: targetQuery.toUpperCase() },
        { email: targetQuery.toLowerCase() },
        { phone: targetQuery }
      ]
    });

    if (!recipientUser) {
      return next(new ApiError(404, `Recipient "${targetQuery}" not found on UNICORN platform.`));
    }

    if (String(recipientUser._id) === String(req.user._id)) {
      return next(new ApiError(400, 'You cannot transfer funds to yourself.'));
    }

    // Debit sender's MAIN wallet (strictly checks available balance)
    await ledgerService.debit({
      userId: req.user._id,
      walletType: 'MAIN',
      amount: numAmount,
      type: 'transfer',
      description: `Transfer to ${recipientUser.name || recipientUser.referralCode} (${recipientUser.referralCode})`,
      subtitle: remarks ? `Note: ${remarks}` : `P2P Transfer to ${recipientUser.referralCode}`
    });

    // Credit recipient's MAIN wallet
    await ledgerService.credit({
      userId: recipientUser._id,
      walletType: 'MAIN',
      amount: numAmount,
      type: 'transfer',
      description: `Transfer from ${req.user.name || req.user.referralCode} (${req.user.referralCode})`,
      subtitle: remarks ? `Note: ${remarks}` : `P2P Transfer from ${req.user.referralCode}`
    });

    res.json({
      success: true,
      message: `Successfully transferred ₹${numAmount.toLocaleString('en-IN')} to ${recipientUser.name} (${recipientUser.referralCode})!`,
      recipient: {
        id: recipientUser._id,
        name: recipientUser.name,
        referralCode: recipientUser.referralCode
      },
      amount: numAmount
    });
  } catch (error) {
    next(error);
  }
};

// 7. Lookup recipient details for P2P preview
exports.lookupRecipient = async (req, res, next) => {
  try {
    const { query } = req.params;
    const clean = (query || '').trim();
    if (!clean) return res.json({ success: false, user: null });

    const recipient = await User.findOne({
      $or: [
        { _id: mongoose.isValidObjectId(clean) ? clean : null },
        { referralCode: clean.toUpperCase() },
        { email: clean.toLowerCase() },
        { phone: clean }
      ]
    }).select('name referralCode email rank');

    if (!recipient) {
      return res.status(404).json({ success: false, message: 'Recipient not found' });
    }

    res.json({
      success: true,
      user: {
        id: recipient._id,
        name: recipient.name,
        referralCode: recipient.referralCode,
        rank: recipient.rank
      }
    });
  } catch (err) {
    next(err);
  }
};

// Export delegation handlers for frontend endpoints
exports.submitDeposit = depositController.submitDeposit;
exports.request2FA = withdrawalController.requestWithdrawalOtp;
exports.submitWithdrawal = withdrawalController.submitWithdrawal;
