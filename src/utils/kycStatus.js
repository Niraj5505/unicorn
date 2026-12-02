export const KYC_STATUSES = [
  'not_submitted',
  'pending',
  'approved',
  'rejected',
  'resubmission_required'
];

export function normalizeKycStatus(rawStatus, kycVerified = false) {
  const s = String(rawStatus || '').trim().toLowerCase();
  if (s === 'approved' || s === 'verified') return 'approved';
  if (s === 'pending') return 'pending';
  if (s === 'rejected') return 'rejected';
  if (s === 'resubmission_required') return 'resubmission_required';
  if (kycVerified === true) return 'approved';
  return 'not_submitted';
}

export function isKycApproved(user) {
  if (!user) return false;
  return normalizeKycStatus(user.kycStatus, user.kycVerified) === 'approved';
}

export function getKycMeta(rawStatus, kycVerified = false) {
  const status = normalizeKycStatus(rawStatus, kycVerified);
  switch (status) {
    case 'approved':
      return {
        status,
        label: 'Approved ✓',
        badgeText: '✓ KYC APPROVED',
        color: 'var(--pos)',
        bg: 'rgba(94, 224, 168, 0.12)'
      };
    case 'pending':
      return {
        status,
        label: 'Pending Review ⏳',
        badgeText: '⏳ KYC PENDING',
        color: '#F59E0B',
        bg: 'rgba(245, 158, 11, 0.12)'
      };
    case 'resubmission_required':
      return {
        status,
        label: 'Resubmission Required ⚠️',
        badgeText: '⚠️ RESUBMIT KYC',
        color: '#F59E0B',
        bg: 'rgba(245, 158, 11, 0.14)'
      };
    case 'rejected':
      return {
        status,
        label: 'Rejected ✕',
        badgeText: '✕ KYC REJECTED',
        color: '#EF4444',
        bg: 'rgba(239, 68, 68, 0.12)'
      };
    default:
      return {
        status: 'not_submitted',
        label: 'Not Submitted',
        badgeText: '⚠️ KYC REQUIRED',
        color: '#EF4444',
        bg: 'rgba(239, 68, 68, 0.12)'
      };
  }
}
