const User = require('../models/User');
const Deposit = require('../models/Deposit');
const Withdrawal = require('../models/Withdrawal');
const Investment = require('../models/Investment');
const Package = require('../models/Package');
const Reward = require('../models/Reward');
const RankReward = require('../models/RankReward');
const AchieverBonus = require('../models/AchieverBonus');
const ReferralIncome = require('../models/ReferralIncome');
const PlatformSettings = require('../models/PlatformSettings');
const AuditLog = require('../models/AuditLog');
const Transaction = require('../models/Transaction');
const { runDailyRoiJob } = require('../jobs/roiJob');
const {
  MILESTONE_PLANS,
  RANK_TARGETS,
  ACTIVE_INVESTMENT_STATUSES,
  getMilestonePlanForCycle,
  getHighestEligibleRank,
  getUserBusinessVolumes
} = require('../services/rewardService');
const ApiError = require('../utils/ApiError');
const ledgerService = require('../services/ledgerService');

// 1. Get Admin Dashboard Metrics
exports.getAdminMetrics = async (req, res, next) => {
  try {
    const [totalUsers, activeInvestments, approvedDeposits, approvedWithdrawals, pendingDepositsCount, pendingWithdrawalsCount] = await Promise.all([
      User.countDocuments({ role: 'user' }),
      Investment.find({ status: { $in: ['confirmed', 'ACTIVE'] } }),
      Deposit.find({ status: { $in: ['approved', 'APPROVED'] } }),
      Withdrawal.find({ status: { $in: ['approved', 'paid', 'completed', 'COMPLETED'] } }),
      Deposit.countDocuments({ status: { $in: ['pending', 'PENDING'] } }),
      Withdrawal.countDocuments({ status: { $in: ['pending', 'PENDING'] } })
    ]);

    const activeStakedVolume = activeInvestments.reduce((acc, i) => acc + Number(i.amount || 0), 0);
    const totalDeposited = approvedDeposits.reduce((acc, d) => acc + Number(d.amount || 0), 0);
    const totalWithdrawn = approvedWithdrawals.reduce((acc, w) => acc + Number(w.amount || 0), 0);
    const dailyRoiDistributed = Math.round(activeStakedVolume * 0.0045);

    res.json({
      success: true,
      metrics: {
        totalUsers,
        activeStakedVolume,
        totalDeposited,
        totalWithdrawn,
        dailyRoiDistributed,
        pendingApprovalsCount: pendingDepositsCount + pendingWithdrawalsCount,
        pendingDepositsCount,
        pendingWithdrawalsCount
      }
    });
  } catch (error) {
    next(error);
  }
};

// 2. Users Management
exports.getAllUsers = async (req, res, next) => {
  try {
    const users = await User.find().select('-password').sort({ createdAt: -1 });
    const userIds = users.map(u => u._id);
    const Wallet = require('../models/Wallet');
    const Investment = require('../models/Investment');
    const [wallets, investments] = await Promise.all([
      Wallet.find({ userId: { $in: userIds }, type: { $in: ['MAIN', 'main'] } }),
      Investment.find({ userId: { $in: userIds }, status: { $in: ['confirmed', 'ACTIVE', 'CONFIRMED', 'active'] } })
    ]);

    const walletMap = {};
    wallets.forEach(w => {
      walletMap[w.userId.toString()] = Number(w.balance || w.balanceINR || 0);
    });

    const investmentMap = {};
    investments.forEach(inv => {
      const uId = inv.userId.toString();
      investmentMap[uId] = (investmentMap[uId] || 0) + (Number(inv.amount) || 0);
    });

    const enrichedUsers = users.map(u => {
      const uObj = u.toObject();
      const investedFromInvs = investmentMap[u._id.toString()] || 0;
      uObj.mainWalletBalance = walletMap[u._id.toString()] || 0;
      uObj.activeInvestedAmount = Math.max(Number(u.activeInvestedAmount || 0), investedFromInvs);
      uObj.isReferralActivated = Boolean(u.isReferralActivated || uObj.activeInvestedAmount > 0);
      return uObj;
    });

    res.json({
      success: true,
      users: enrichedUsers
    });
  } catch (error) {
    next(error);
  }
};

exports.updateUserStatus = async (req, res, next) => {
  try {
    const { status, kycStatus, rank, role, reason } = req.body;
    const user = await User.findById(req.params.id);

    if (!user) return next(new ApiError(404, 'User not found.'));

    const allowedRanks = ['Starter UC Fincorp', ...RANK_TARGETS.map(r => r.rankName)];
    let rankOverrideDetails = null;
    if (rank !== undefined && rank !== null && rank !== '') {
      if (!allowedRanks.includes(rank)) {
        return next(new ApiError(400, `Invalid rank "${rank}". Allowed ranks: ${allowedRanks.join(', ')}.`));
      }
      if (user.rank !== rank) {
        rankOverrideDetails = {
          previousRank: user.rank || 'Starter UC Fincorp',
          newRank: rank,
          adminId: req.user._id,
          reason: String(reason || 'Manual rank update by administrator').trim(),
          timestamp: new Date()
        };
        user.rank = rank;
      }
    }

    if (status) user.status = status;
    if (kycStatus) user.kycStatus = kycStatus;
    if (role) user.role = role;

    await user.save();

    if (rankOverrideDetails) {
      await AuditLog.create({
        performedBy: req.user._id,
        action: 'MANUAL_RANK_OVERRIDE',
        entityType: 'User',
        entityId: user._id,
        details: rankOverrideDetails
      });
    }

    await AuditLog.create({
      performedBy: req.user._id,
      action: 'UPDATE_USER_STATUS',
      entityType: 'User',
      entityId: user._id,
      details: { status, kycStatus, rank, role, reason: reason || null }
    });

    res.json({
      success: true,
      message: 'User status updated successfully.',
      user
    });
  } catch (error) {
    next(error);
  }
};

exports.approveKyc = async (req, res, next) => {
  try {
    const { notes } = req.body || {};
    const user = await User.findById(req.params.id);
    if (!user) return next(new ApiError(404, 'User not found.'));

    const now = new Date();
    user.kycStatus = 'approved';
    user.kycVerified = true;
    user.kycVerifiedAt = now;
    user.kycReviewedAt = now;
    user.kycReviewedBy = req.user._id;
    user.kycRejectionReason = null;
    await user.save();

    try {
      await AuditLog.create({
        performedBy: req.user._id,
        action: 'APPROVE_KYC',
        entityType: 'User',
        entityId: user._id,
        details: {
          documentType: user.kycDocumentType,
          documentId: user.kycDocumentId,
          kycStatus: 'approved',
          notes: notes || 'Approved by Admin'
        }
      });
    } catch (auditErr) {
      console.warn('AuditLog creation notice:', auditErr.message);
    }

    res.json({
      success: true,
      message: `KYC for ${user.name} approved successfully.`,
      user
    });
  } catch (error) {
    next(error);
  }
};

exports.rejectKyc = async (req, res, next) => {
  try {
    const { reason } = req.body || {};
    const user = await User.findById(req.params.id);
    if (!user) return next(new ApiError(404, 'User not found.'));

    const cleanReason = String(reason || 'Rejected by Admin').trim();
    user.kycStatus = 'rejected';
    user.kycVerified = false;
    user.kycReviewedAt = new Date();
    user.kycReviewedBy = req.user._id;
    user.kycRejectionReason = cleanReason;
    await user.save();

    try {
      await AuditLog.create({
        performedBy: req.user._id,
        action: 'REJECT_KYC',
        entityType: 'User',
        entityId: user._id,
        details: {
          documentType: user.kycDocumentType,
          documentId: user.kycDocumentId,
          kycStatus: 'rejected',
          reason: cleanReason
        }
      });
    } catch (auditErr) {
      console.warn('AuditLog creation notice:', auditErr.message);
    }

    res.json({
      success: true,
      message: `KYC for ${user.name} rejected.`,
      user
    });
  } catch (error) {
    next(error);
  }
};

exports.requestKycResubmission = async (req, res, next) => {
  try {
    const { reason } = req.body || {};
    const user = await User.findById(req.params.id);
    if (!user) return next(new ApiError(404, 'User not found.'));

    const cleanReason = String(reason || 'Document resubmission required by Admin').trim();
    user.kycStatus = 'resubmission_required';
    user.kycVerified = false;
    user.kycReviewedAt = new Date();
    user.kycReviewedBy = req.user._id;
    user.kycRejectionReason = cleanReason;
    await user.save();

    try {
      await AuditLog.create({
        performedBy: req.user._id,
        action: 'REQUEST_KYC_RESUBMISSION',
        entityType: 'User',
        entityId: user._id,
        details: {
          documentType: user.kycDocumentType,
          documentId: user.kycDocumentId,
          kycStatus: 'resubmission_required',
          reason: cleanReason
        }
      });
    } catch (auditErr) {
      console.warn('AuditLog creation notice:', auditErr.message);
    }

    res.json({
      success: true,
      message: `KYC resubmission requested for ${user.name}.`,
      user
    });
  } catch (error) {
    next(error);
  }
};

// 3. Packages Management
exports.getAllPackages = async (req, res, next) => {
  try {
    const packages = await Package.find().sort({ tier: 1 });
    res.json({
      success: true,
      packages
    });
  } catch (error) {
    next(error);
  }
};

exports.createPackage = async (req, res, next) => {
  try {
    const pkg = await Package.create(req.body);
    await AuditLog.create({
      performedBy: req.user._id,
      action: 'CREATE_PACKAGE',
      entityType: 'Package',
      entityId: pkg._id,
      details: req.body
    });
    res.status(201).json({
      success: true,
      message: 'Package created successfully.',
      package: pkg
    });
  } catch (error) {
    next(error);
  }
};

exports.updatePackage = async (req, res, next) => {
  try {
    const pkg = await Package.findByIdAndUpdate(req.params.id, req.body, { new: true });
    if (!pkg) return next(new ApiError(404, 'Package not found.'));

    await AuditLog.create({
      performedBy: req.user._id,
      action: 'UPDATE_PACKAGE',
      entityType: 'Package',
      entityId: pkg._id,
      details: req.body
    });

    res.json({
      success: true,
      message: 'Package updated successfully.',
      package: pkg
    });
  } catch (error) {
    next(error);
  }
};

// 4. Deposits Management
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

exports.updateDeposit = async (req, res, next) => {
  try {
    const { status, reviewNotes } = req.body;
    const deposit = await Deposit.findById(req.params.id);
    if (!deposit) return next(new ApiError(404, 'Deposit request not found.'));

    if (status === 'approved' && deposit.status === 'pending') {
      await ledgerService.credit({
        userId: deposit.userId,
        walletType: 'main',
        amount: deposit.amount,
        type: 'deposit',
        referenceId: String(deposit._id),
        description: `Deposit Approved · ${deposit.paymentMethod}`,
        subtitle: `Ref: ${deposit.transactionReference ? deposit.transactionReference.slice(0, 16) : ''}...`
      });
      deposit.status = 'approved';
    } else if (status === 'rejected' && deposit.status === 'pending') {
      deposit.status = 'rejected';
      deposit.reviewNotes = reviewNotes || 'Rejected by administrator';
    }

    deposit.reviewedBy = req.user._id;
    deposit.reviewedAt = new Date();
    await deposit.save();

    await AuditLog.create({
      performedBy: req.user._id,
      action: `DEPOSIT_${status.toUpperCase()}`,
      entityType: 'Deposit',
      entityId: deposit._id,
      details: { status, reviewNotes }
    });

    res.json({
      success: true,
      message: `Deposit updated to ${deposit.status}.`,
      deposit
    });
  } catch (error) {
    next(error);
  }
};

// 5. Withdrawals Management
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

exports.updateWithdrawal = async (req, res, next) => {
  try {
    const { status, adminNotes, txHash } = req.body;
    const withdrawal = await Withdrawal.findById(req.params.id);
    if (!withdrawal) return next(new ApiError(404, 'Withdrawal request not found.'));

    if (status === 'approved' && withdrawal.status === 'pending') {
      await ledgerService.finalizeWithdrawal(withdrawal.userId, withdrawal.walletSource, withdrawal.amount);
      withdrawal.status = 'approved';
    } else if (status === 'rejected' && withdrawal.status === 'pending') {
      await ledgerService.releaseReservedWithdrawal(withdrawal.userId, withdrawal.walletSource, withdrawal.amount);
      withdrawal.status = 'rejected';
      withdrawal.adminNotes = adminNotes || 'Rejected by administrator';
    } else if (status === 'paid' || status === 'COMPLETED') {
      if (withdrawal.status === 'pending') {
        await ledgerService.finalizeWithdrawal(withdrawal.userId, withdrawal.walletSource, withdrawal.amount);
      }
      withdrawal.status = 'paid';
      if (txHash) withdrawal.txHash = txHash;
    }

    withdrawal.reviewedBy = req.user._id;
    withdrawal.reviewedAt = new Date();
    await withdrawal.save();

    await AuditLog.create({
      performedBy: req.user._id,
      action: `WITHDRAWAL_${status.toUpperCase()}`,
      entityType: 'Withdrawal',
      entityId: withdrawal._id,
      details: { status, adminNotes, txHash }
    });

    res.json({
      success: true,
      message: `Withdrawal updated to ${withdrawal.status}.`,
      withdrawal
    });
  } catch (error) {
    next(error);
  }
};

// 6. Referral Rewards Management
exports.getAllReferralRewards = async (req, res, next) => {
  try {
    const incomes = await ReferralIncome.find()
      .populate('sponsorId', 'name email referralCode')
      .populate('fromUserId', 'name email referralCode')
      .sort({ date: -1 })
      .limit(200);
    res.json({
      success: true,
      referralRewards: incomes
    });
  } catch (error) {
    next(error);
  }
};

exports.updateReferralReward = async (req, res, next) => {
  try {
    const { status } = req.body;
    const income = await ReferralIncome.findByIdAndUpdate(req.params.id, { status }, { new: true });
    if (!income) return next(new ApiError(404, 'Referral income record not found.'));
    res.json({
      success: true,
      message: 'Referral reward updated successfully.',
      referralReward: income
    });
  } catch (error) {
    next(error);
  }
};

// 7. Rank Rewards & Traceability Management (supports filters: userId, milestone, from, to)
exports.getAllRankRewards = async (req, res, next) => {
  try {
    const { userId, milestone, from, to } = req.query || {};
    const query = { type: 'rank_bonus' };
    if (userId && require('mongoose').Types.ObjectId.isValid(userId)) {
      query.userId = userId;
    }
    if (milestone) {
      query.$or = [{ planKey: String(milestone) }, { rankName: new RegExp(String(milestone), 'i') }];
    }
    if (from || to) {
      query.achievedAt = {};
      if (from) query.achievedAt.$gte = new Date(from);
      if (to) query.achievedAt.$lte = new Date(to);
    }

    const rankRewards = await Reward.find(query)
      .populate('userId', 'name email referralCode rank milestoneCycle milestoneAccumulated')
      .populate('sourceInvestmentIds', 'amount packageName userId createdAt')
      .populate('bonusTransactionId', '_id amount balanceBefore balanceAfter createdAt')
      .sort({ achievedAt: -1, createdAt: -1 })
      .lean();

    const userIds = rankRewards.map(r => r.userId?._id || r.userId).filter(Boolean);
    const rankTypes = [
      'rank_reward', 'RANK_REWARD',
      'RANK_BONUS_PLAN_A', 'RANK_BONUS_PLAN_B', 'RANK_BONUS_PLAN_C',
      'RANK_BONUS_PLAN_D', 'RANK_BONUS_PLAN_E', 'RANK_BONUS_PLAN_F'
    ];
    const rankTxns = userIds.length > 0
      ? await Transaction.find({ userId: { $in: userIds }, type: { $in: rankTypes } }).lean()
      : [];

    const txByKey = new Map();
    for (const tx of rankTxns) {
      if (tx.idempotencyKey) txByKey.set(tx.idempotencyKey, tx);
    }

    const enriched = rankRewards.map(r => {
      const uid = String(r.userId?._id || r.userId);
      const target = Number(r.targetVolume || r.targetINR || 0);
      const cycle = Number(r.cycleNumber || 1);
      const tx = r.bonusTransactionId || txByKey.get(`rank_milestone_${uid}_C${cycle}_${r.planKey}`) || txByKey.get(`rank_reward_${uid}_${target}`) || null;
      return {
        ...r,
        transactionId: tx?._id || null,
        idempotencyKey: tx?.idempotencyKey || null,
        balanceBefore: tx?.balanceBefore ?? null,
        balanceAfter: tx?.balanceAfter ?? null
      };
    });

    res.json({
      success: true,
      rankRewards: enriched
    });
  } catch (error) {
    next(error);
  }
};

exports.getUserRankTrace = async (req, res, next) => {
  try {
    const user = await User.findById(req.params.id).select('-password').lean();
    if (!user) return next(new ApiError(404, 'User not found.'));

    const volumes = await getUserBusinessVolumes(user._id, user.referralCode);
    const milestoneCycle = Math.max(1, Number(user.milestoneCycle || 1));
    const cycleAccumulated = Number(user.milestoneAccumulated || 0);
    const activePlan = getMilestonePlanForCycle(milestoneCycle);

    // Build complete referral hierarchy (BFS unlimited depth, cycle-safe)
    const visitedIds = new Set([String(user._id)]);
    const hierarchy = [];
    const memberLevelMap = new Map([[String(user._id), { level: 0, member: user }]]);

    let frontierIds = [user._id];
    let frontierCodes = user.referralCode ? [user.referralCode] : [];
    let level = 1;

    while (frontierIds.length > 0 || frontierCodes.length > 0) {
      const orClauses = [];
      if (frontierCodes.length > 0) orClauses.push({ referredBy: { $in: frontierCodes } });
      if (frontierIds.length > 0) orClauses.push({ sponsorId: { $in: frontierIds } });
      if (orClauses.length === 0) break;

      const members = await User.find({ $or: orClauses })
        .select('name email phone referralCode referredBy activeInvestedAmount status rank createdAt')
        .lean();

      const nextIds = [];
      const nextCodes = [];
      for (const m of members) {
        const mId = String(m._id);
        if (visitedIds.has(mId)) continue;
        visitedIds.add(mId);
        const entry = {
          level,
          userId: m._id,
          name: m.name,
          email: m.email,
          referralCode: m.referralCode,
          referredBy: m.referredBy,
          status: m.status
        };
        hierarchy.push(entry);
        memberLevelMap.set(mId, { level, member: m });
        nextIds.push(m._id);
        if (m.referralCode) nextCodes.push(m.referralCode);
      }

      frontierIds = nextIds;
      frontierCodes = nextCodes;
      level += 1;
    }

    const allUserIds = [user._id, ...hierarchy.map(h => h.userId)];
    const contributingInvsRaw = await Investment.find({
      userId: { $in: allUserIds },
      status: { $in: ACTIVE_INVESTMENT_STATUSES }
    }).sort({ createdAt: -1 }).lean();

    const contributingInvestments = contributingInvsRaw.map(inv => {
      const meta = memberLevelMap.get(String(inv.userId));
      return {
        investmentId: inv._id,
        investorId: inv.userId,
        investorName: meta?.member?.name || 'Unknown',
        investorEmail: meta?.member?.email || '',
        level: meta?.level ?? 0,
        packageName: inv.packageName,
        amount: Number(inv.amount || 0),
        status: inv.status,
        confirmedAt: inv.startDate || inv.createdAt
      };
    });

    const [history, rankTransactions, incomeCap] = await Promise.all([
      Reward.find({ userId: user._id, type: 'rank_bonus' })
        .populate('sourceInvestmentIds', 'amount packageName userId createdAt')
        .populate('bonusTransactionId', '_id amount balanceBefore balanceAfter createdAt')
        .sort({ cycleNumber: 1, targetVolume: 1 })
        .lean(),
      Transaction.find({
        userId: user._id,
        type: {
          $in: [
            'rank_reward', 'RANK_REWARD',
            'RANK_BONUS_PLAN_A', 'RANK_BONUS_PLAN_B', 'RANK_BONUS_PLAN_C',
            'RANK_BONUS_PLAN_D', 'RANK_BONUS_PLAN_E', 'RANK_BONUS_PLAN_F'
          ]
        }
      }).sort({ createdAt: -1 }).lean(),
      require('../services/incomeCapService').getIncomeCapSummary(user._id)
    ]);

    const totalRankRewardsEarned = history.reduce(
      (sum, r) => sum + Number(r.bonusAmount || r.bonusINR || 0),
      0
    );

    res.json({
      success: true,
      trace: {
        user: {
          _id: user._id,
          name: user.name,
          email: user.email,
          referralCode: user.referralCode,
          rank: user.rank
        },
        personalBusiness: volumes.personalVolume,
        networkBusiness: volumes.networkVolume,
        totalBusiness: volumes.totalBusiness,
        milestoneCycle,
        activePlan,
        cycleAccumulated,
        lastAchievedMilestone: user.lastAchievedMilestone || null,
        lastMilestoneCompletedAt: user.lastMilestoneCompletedAt || null,
        currentRank: user.lastAchievedMilestone || user.rank || 'Starter UC Fincorp',
        nextRankTarget: activePlan ? activePlan.target : null,
        nextRankName: activePlan ? activePlan.rankName : null,
        remainingBusiness: activePlan ? Math.max(0, activePlan.target - cycleAccumulated) : 0,
        pendingMilestones: MILESTONE_PLANS.filter(p => p.cycle >= milestoneCycle),
        totalRankRewardsEarned,
        hierarchy,
        contributingInvestments,
        history,
        rankTransactions,
        incomeCap
      }
    });
  } catch (error) {
    next(error);
  }
};

// 7b. Admin 3X Income Cap Management & Audit
exports.getIncomeCapOverview = async (req, res, next) => {
  try {
    const { getIncomeCapSummary } = require('../services/incomeCapService');
    const users = await User.find({ role: 'user' }).select('name email referralCode incomeStatus incomeStoppedAt incomeStopReason').lean();
    const summaries = await Promise.all(
      users.map(async (u) => {
        const cap = await getIncomeCapSummary(u._id);
        return {
          userId: u._id,
          name: u.name,
          email: u.email,
          referralCode: u.referralCode,
          ...cap
        };
      })
    );
    res.json({
      success: true,
      users: summaries,
      limitReachedUsers: summaries.filter(s => ['MAX_LIMIT_REACHED', 'STOPPED'].includes(s.incomeStatus))
    });
  } catch (error) {
    next(error);
  }
};

exports.updateUserIncomeStatus = async (req, res, next) => {
  try {
    const { incomeStatus, reason } = req.body || {};
    if (!['ACTIVE', 'STOPPED'].includes(incomeStatus)) {
      return next(new ApiError(400, 'Manual override status must be ACTIVE or STOPPED.'));
    }

    const user = await User.findById(req.params.id);
    if (!user) return next(new ApiError(404, 'User not found.'));

    const { getIncomeCapSummary, syncUserIncomeStatus } = require('../services/incomeCapService');
    const previousStatus = user.incomeStatus || 'ACTIVE';
    let finalStatus = incomeStatus;

    if (incomeStatus === 'ACTIVE') {
      const capSummary = await getIncomeCapSummary(user._id);
      if (
        capSummary.maxIncomeLimit <= 0 ||
        capSummary.remainingIncome <= 0 ||
        capSummary.totalIncomeReceived >= capSummary.maxIncomeLimit
      ) {
        return next(new ApiError(400, 'Cannot resume income: user has already reached their 3X maximum income limit.'));
      }

      user.incomeStatus = 'ACTIVE';
      user.incomeStoppedAt = null;
      user.incomeStopReason = null;
      await user.save();

      const synced = await syncUserIncomeStatus(user._id);
      finalStatus = synced.incomeStatus;
    } else {
      user.incomeStatus = 'STOPPED';
      user.incomeStoppedAt = new Date();
      user.incomeStopReason = String(reason || 'Stopped by administrator').trim();
      await user.save();
    }

    await AuditLog.create({
      performedBy: req.user._id,
      action: 'MANUAL_INCOME_STATUS_OVERRIDE',
      entityType: 'User',
      entityId: user._id,
      details: {
        previousStatus,
        newStatus: finalStatus,
        reason: reason || null,
        timestamp: new Date()
      }
    });

    res.json({
      success: true,
      message: `Income status updated to ${finalStatus}.`,
      incomeStatus: finalStatus
    });
  } catch (error) {
    next(error);
  }
};

exports.reverseIncomeTx = async (req, res, next) => {
  try {
    const reason = String(req.body?.reason || 'Reversed by administrator').trim();
    const result = await ledgerService.reverseIncomeTransaction(req.params.id, req.user._id, reason);
    res.json({
      success: true,
      message: 'Income transaction reversed and 3X eligibility recalculated.',
      ...result
    });
  } catch (error) {
    next(error);
  }
};

// 8. Achiever Bonuses Management
exports.getAllAchieverBonuses = async (req, res, next) => {
  try {
    const achievers = await AchieverBonus.find()
      .populate('userId', 'name email referralCode')
      .sort({ qualificationDate: -1 });
    res.json({
      success: true,
      achieverBonuses: achievers
    });
  } catch (error) {
    next(error);
  }
};

exports.updateAchieverBonus = async (req, res, next) => {
  try {
    const { status } = req.body;
    const bonus = await AchieverBonus.findByIdAndUpdate(req.params.id, { status }, { new: true });
    if (!bonus) return next(new ApiError(404, 'Achiever bonus record not found.'));
    res.json({
      success: true,
      message: 'Achiever bonus updated successfully.',
      achieverBonus: bonus
    });
  } catch (error) {
    next(error);
  }
};

// 9. Financial & User Reports
exports.getFinancialReport = async (req, res, next) => {
  try {
    const [deposits, withdrawals, investments] = await Promise.all([
      Deposit.aggregate([
        { $match: { status: 'approved' } },
        { $group: { _id: '$currency', total: { $sum: '$amount' }, count: { $sum: 1 } } }
      ]),
      Withdrawal.aggregate([
        { $match: { status: { $in: ['approved', 'paid'] } } },
        { $group: { _id: '$payoutMethod', total: { $sum: '$amount' }, count: { $sum: 1 } } }
      ]),
      Investment.aggregate([
        { $group: { _id: '$packageName', total: { $sum: '$amount' }, count: { $sum: 1 } } }
      ])
    ]);

    res.json({
      success: true,
      data: {
        depositsSummary: deposits,
        withdrawalsSummary: withdrawals,
        investmentsSummary: investments
      }
    });
  } catch (error) {
    next(error);
  }
};

// 10. Platform Settings Management
exports.getPlatformSettings = async (req, res, next) => {
  try {
    let settings = await PlatformSettings.findOne({ isCurrent: true });
    if (!settings) {
      settings = await PlatformSettings.create({ isCurrent: true });
    }
    res.json({
      success: true,
      settings
    });
  } catch (error) {
    next(error);
  }
};

exports.updatePlatformSettings = async (req, res, next) => {
  try {
    let settings = await PlatformSettings.findOneAndUpdate(
      { isCurrent: true },
      { $set: req.body },
      { new: true, upsert: true, runValidators: true }
    );

    await AuditLog.create({
      performedBy: req.user._id,
      action: 'UPDATE_PLATFORM_SETTINGS',
      entityType: 'PlatformSettings',
      entityId: settings._id,
      details: req.body
    });

    res.json({
      success: true,
      message: 'Platform settings updated successfully.',
      settings
    });
  } catch (error) {
    next(error);
  }
};

// 11. Manually Trigger Daily ROI Cycle
exports.triggerDailyRoiCycle = async (req, res, next) => {
  try {
    const result = await runDailyRoiJob();

    await AuditLog.create({
      performedBy: req.user._id,
      action: 'TRIGGER_DAILY_ROI',
      entityType: 'System',
      entityId: 'ROI_JOB',
      details: result
    });

    res.json({
      success: true,
      message: `Executed 0.45% Daily ROI & Multi-level referral distributions for ${result.processedCount} investments. Total: ₹${result.totalRoiPaid.toLocaleString('en-IN')}`,
      ...result
    });
  } catch (error) {
    next(error);
  }
};

// 12. Audit Logs
exports.getAuditLogs = async (req, res, next) => {
  try {
    const logs = await AuditLog.find().populate('performedBy', 'name email role').sort({ createdAt: -1 }).limit(100);
    res.json({
      success: true,
      logs
    });
  } catch (error) {
    next(error);
  }
};
