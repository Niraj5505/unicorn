const mongoose = require('mongoose');

const milestoneEventSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  investmentId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Investment',
    required: true
  },
  investorId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  amount: {
    type: Number,
    required: true
  },
  cycleNumber: {
    type: Number,
    required: true
  },
  planKey: {
    type: String,
    required: true
  }
}, {
  timestamps: true
});

milestoneEventSchema.index({ userId: 1, investmentId: 1 }, { unique: true });

module.exports = mongoose.models.MilestoneEvent || mongoose.model('MilestoneEvent', milestoneEventSchema);
