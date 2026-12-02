const KYC_STATUSES = [
  'not_submitted',
  'pending',
  'approved',
  'rejected',
  'resubmission_required'
];

function normalizeKycStatus(rawStatus, kycVerified = false) {
  const s = String(rawStatus || '').trim().toLowerCase();
  if (s === 'approved' || s === 'verified') return 'approved';
  if (s === 'pending') return 'pending';
  if (s === 'rejected') return 'rejected';
  if (s === 'resubmission_required') return 'resubmission_required';
  if (kycVerified === true) return 'approved';
  return 'not_submitted';
}

function isKycApproved(user) {
  if (!user) return false;
  return normalizeKycStatus(user.kycStatus, user.kycVerified) === 'approved';
}

module.exports = {
  KYC_STATUSES,
  normalizeKycStatus,
  isKycApproved
};
