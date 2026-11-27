const Reward = require('../models/Reward');
const User = require('../models/User');
const Investment = require('../models/Investment');

const ACHIEVER_TRIPS = [
  { target: 500000, trip: 'Goa Trip' },
  { target: 1500000, trip: 'Andaman Trip' },
  { target: 3000000, trip: 'Thailand Trip' },
  { target: 5000000, trip: 'Dubai Trip' },
  { target: 10000000, trip: 'Europe Trip' }
];

const ACTIVE_INVESTMENT_STATUSES = ['confirmed', 'ACTIVE', 'CONFIRMED', 'active'];

/**
 * Calculates direct volume and team volume for a user
 */
async function getUserBusinessVolumes(userId, userReferralCode) {
  const personalInvs = await Investment.find({ userId, status: { $in: ACTIVE_INVESTMENT_STATUSES } });
  const personalVolume = personalInvs.reduce((acc, i) => acc + Number(i.amount || 0), 0);

  const directs = await User.find({ referredBy: userReferralCode });
  const directIds = directs.map(d => d._id);
  const directInvs = await Investment.find({ userId: { $in: directIds }, status: { $in: ACTIVE_INVESTMENT_STATUSES } });
  const directVolume = directInvs.reduce((acc, i) => acc + Number(i.amount || 0), 0);

  const totalBusiness = personalVolume + directVolume;
  return { personalVolume, directVolume, totalBusiness };
}

/**
 * Evaluates and awards Achiever Trips only (Rank Reward Bonus logic removed)
 */
async function evaluateAndAwardRewards(user, approvedInvestment = null) {
  const { directVolume, totalBusiness } = await getUserBusinessVolumes(user._id, user.referralCode);

  // Achiever Trips (Within 4 Months)
  const joinedDate = new Date(user.createdAt || Date.now());
  const isWithin4Months = (Date.now() - joinedDate.getTime()) <= (120 * 24 * 60 * 60 * 1000);

  if (isWithin4Months) {
    for (const t of ACHIEVER_TRIPS) {
      if (directVolume >= t.target) {
        const alreadyWon = await Reward.findOne({
          userId: user._id,
          type: 'achiever_trip',
          targetVolume: t.target
        });

        if (!alreadyWon) {
          await Reward.create({
            userId: user._id,
            type: 'achiever_trip',
            rewardName: t.trip,
            targetVolume: t.target,
            status: 'claimed'
          });
        }
      }
    }
  }

  return { awardedRank: null, totalBusiness, directVolume };
}

module.exports = {
  ACHIEVER_TRIPS,
  getUserBusinessVolumes,
  evaluateAndAwardRewards
};
