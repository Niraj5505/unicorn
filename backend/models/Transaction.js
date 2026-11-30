const mongoose = require('mongoose');

const transactionSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  walletId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Wallet',
    default: null
  },
  walletType: {
    type: String,
    enum: ['main', 'income', 'roi', 'referral', 'unc', 'MAIN', 'INCOME', 'ROI', 'REFERRAL', 'UNC'],
    required: true
  },
  type: {
    type: String,
    enum: [
      'deposit', 'withdrawal', 'invest', 'roi_credit', 'referral_bonus', 'rank_reward', 'transfer', 'refund',
      'DEPOSIT', 'WITHDRAWAL', 'INVEST', 'ROI', 'REFERRAL', 'RANK_REWARD', 'TRANSFER', 'REFUND',
      'RANK_BONUS_PLAN_A', 'RANK_BONUS_PLAN_B', 'RANK_BONUS_PLAN_C', 'RANK_BONUS_PLAN_D', 'RANK_BONUS_PLAN_E', 'RANK_BONUS_PLAN_F'
    ],
    required: true,
    index: true
  },
  amount: {
    type: Number,
    required: true
  },
  amountINR: {
    type: Number,
    default: function() { return this.amount; }
  },
  amountUNC: {
    type: Number,
    default: 0
  },
  idempotencyKey: {
    type: String,
    unique: true,
    sparse: true,
    index: true
  },
  amountFormatted: {
    type: String,
    default: function() { return `₹${this.amount ? this.amount.toLocaleString('en-IN') : 0}`; }
  },
  entryType: {
    type: String,
    enum: ['credit', 'debit'],
    required: true
  },
  balanceBefore: {
    type: Number,
    default: 0
  },
  balanceAfter: {
    type: Number,
    default: 0
  },
  referenceId: {
    type: String,
    default: ''
  },
  description: {
    type: String,
    required: true
  },
  subtitle: {
    type: String,
    default: ''
  },
  status: {
    type: String,
    enum: ['pending', 'completed', 'rejected', 'failed', 'reversed'],
    default: 'completed'
  },
  requestedAmount: {
    type: Number,
    default: null
  },
  txHash: {
    type: String,
    default: ''
  }
}, {
  timestamps: true
});

module.exports = mongoose.models.Transaction || mongoose.model('Transaction', transactionSchema);

