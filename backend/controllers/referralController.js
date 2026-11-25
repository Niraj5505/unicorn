const User = require('../models/User');
const Investment = require('../models/Investment');
const {
  REFERRAL_CONFIG,
  ACTIVE_INVESTMENT_STATUSES,
  getTierRuleForLevel
} = require('../services/referralService');

// 1. Get Full Multi-Level Referral Overview (Levels 1..26+ with eligibility & ROI-on-ROI metrics)
exports.getReferralOverview = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    // Load user's own active investments
    const personalInvs = await Investment.find({
      userId: user._id,
      status: { $in: ACTIVE_INVESTMENT_STATUSES }
    }).lean();
    const personalVolume = personalInvs.reduce((acc, i) => acc + (Number(i.amount) || 0), 0);
    const activeInvestedAmount = Math.max(Number(user.activeInvestedAmount || 0), personalVolume);
    const isReferralActivated = Boolean(user.isReferralActivated || activeInvestedAmount > 0);

    // Traverse downline hierarchy level by level using BFS (with cycle guard)
    const levelsRaw = {};
    const allDownlines = [];
    const visitedIds = new Set([String(user._id)]);
    let frontierCodes = user.referralCode ? [user.referralCode] : [];
    let level = 1;
    let maxLevelReached = 0;

    while (frontierCodes.length > 0) {
      const members = await User.find({ referredBy: { $in: frontierCodes } })
        .select('name email phone walletAddress kycStatus referralCode activeInvestedAmount status createdAt')
        .lean();

      const nextCodes = [];
      const levelMembers = [];

      for (const m of members) {
        const mId = String(m._id);
        if (visitedIds.has(mId)) continue;
        visitedIds.add(mId);
        levelMembers.push(m);
        allDownlines.push({ member: m, level });
        if (m.referralCode) nextCodes.push(m.referralCode);
      }

      if (levelMembers.length > 0) {
        levelsRaw[level] = levelMembers;
        maxLevelReached = level;
      }

      frontierCodes = nextCodes;
      level++;
    }

    // Bulk load active investments for all downline members
    const allIds = allDownlines.map(entry => entry.member._id);
    const allActiveInvs = allIds.length > 0
      ? await Investment.find({
          userId: { $in: allIds },
          status: { $in: ACTIVE_INVESTMENT_STATUSES }
        }).lean()
      : [];

    const invsByUser = new Map();
    for (const inv of allActiveInvs) {
      const uId = String(inv.userId);
      if (!invsByUser.has(uId)) invsByUser.set(uId, []);
      invsByUser.get(uId).push(inv);
    }

    // Count verified active directs at Level 1 (active status + active capital)
    const level1Members = levelsRaw[1] || [];
    const activeDirectsCount = level1Members.filter(d => {
      const isActiveStatus = String(d.status || 'active').toLowerCase() === 'active';
      const hasInv = (invsByUser.get(String(d._id)) || []).length > 0;
      return isActiveStatus && (hasInv || Number(d.activeInvestedAmount || 0) > 0);
    }).length;

    const levels = {};
    let directVolume = 0;
    let teamVolume = 0;

    for (const [lvlStr, rawMembers] of Object.entries(levelsRaw)) {
      const lvl = Number(lvlStr);
      const rule = getTierRuleForLevel(lvl);
      const rate = rule ? rule.rate : 0;
      const minDirects = rule ? rule.minDirects : 0;
      const isLevelUnlocked = Boolean(isReferralActivated && activeDirectsCount >= minDirects);

      levels[lvl] = rawMembers.map((d) => {
        const activeInvs = invsByUser.get(String(d._id)) || [];
        const totalActive = activeInvs.reduce((acc, i) => acc + (Number(i.amount) || 0), 0);
        const dailyRoi = activeInvs.reduce((acc, i) => acc + (Number(i.dailyRoiAmount) || Math.floor(Number(i.amount || 0) * 0.0045)), 0);
        const potentialComm = Math.round(dailyRoi * rate * 100) / 100;
        const effectiveComm = isLevelUnlocked ? potentialComm : 0;

        if (lvl === 1) directVolume += totalActive;
        teamVolume += totalActive;

        return {
          id: String(d._id),
          level: lvl,
          name: d.name || 'Member',
          email: d.email || '',
          phone: d.phone || '',
          joined: d.createdAt ? new Date(d.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : 'Recently',
          active: totalActive > 0 ? `₹${totalActive.toLocaleString('en-IN')}` : '₹0',
          activeNum: totalActive,
          package: activeInvs[0]?.packageName || (totalActive > 0 ? 'Active Staking' : 'Registered'),
          dailyRoi: dailyRoi > 0 ? `₹${dailyRoi.toLocaleString('en-IN')}` : '₹0',
          rate,
          rateLabel: rule?.rateLabel || `${Number((rate * 100).toFixed(3))}%`,
          unlocked: isLevelUnlocked,
          potentialCommission: potentialComm,
          myCommission: effectiveComm > 0 ? `₹${effectiveComm}/day` : '₹0/day',
          status: totalActive > 0 ? 'Active' : 'Registered'
        };
      });
    }

    // Build 5-tier summary matching the ROI-on-ROI specification
    const tierSummary = REFERRAL_CONFIG.tiers.map(t => {
      const [start, end] = t.levelRange || [t.level, t.level];
      let memberCount = 0;
      let activeVolume = 0;
      for (const [lvlStr, members] of Object.entries(levels)) {
        const lvl = Number(lvlStr);
        if (lvl >= start && (end === null || end === undefined || lvl <= end)) {
          memberCount += members.length;
          activeVolume += members.reduce((acc, m) => acc + Number(m.activeNum || 0), 0);
        }
      }
      return {
        label: t.label,
        levelRange: [start, end],
        rate: t.rate,
        rateLabel: t.rateLabel || `${Number((t.rate * 100).toFixed(3))}%`,
        minDirects: t.minDirects,
        activeDirects: activeDirectsCount,
        unlocked: Boolean(isReferralActivated && activeDirectsCount >= t.minDirects),
        memberCount,
        activeVolume
      };
    });

    const totalBusiness = personalVolume + teamVolume;
    const directs = levels[1] || [];

    res.json({
      success: true,
      data: {
        referralCode: user.referralCode,
        referredBy: user.referredBy,
        directsCount: directs.length,
        activeDirectsCount,
        totalDownlineCount: allDownlines.length,
        maxLevelReached,
        personalVolume,
        directVolume,
        teamVolume,
        totalBusiness,
        isReferralActivated,
        activeInvestedAmount,
        referralTiers: REFERRAL_CONFIG.tiers,
        tierSummary,
        levels,
        directs
      }
    });
  } catch (error) {
    next(error);
  }
};

// 2. Explicit Referral Activation Endpoint
exports.activateReferral = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    const Investment = require('../models/Investment');
    const activeInvestments = await Investment.find({
      userId: req.user._id,
      status: { $in: ['confirmed', 'ACTIVE', 'CONFIRMED', 'active'] }
    });
    const totalInvested = activeInvestments.reduce((acc, i) => acc + (Number(i.amount) || 0), 0);
    const effectiveCapital = Math.max(Number(user.activeInvestedAmount || 0), totalInvested);

    user.isReferralActivated = true;
    if (effectiveCapital > 0) {
      user.activeInvestedAmount = effectiveCapital;
    }
    await user.save();

    return res.json({
      success: true,
      message: 'Referral account successfully activated!',
      isReferralActivated: true,
      activeInvestedAmount: user.activeInvestedAmount || 0
    });
  } catch (error) {
    next(error);
  }
};

