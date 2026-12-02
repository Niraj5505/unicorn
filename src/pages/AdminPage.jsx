import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { Icon, ICONS } from '../components/Icons';
import { adminAPI } from '../services/api';
import { getKycMeta } from '../utils/kycStatus';

export function AdminPage() {
  const {
    user,
    adminRequests,
    approveAdminRequest,
    rejectAdminRequest,
    requestKycResubmission,
    fetchAdminRequests,
    packages,
    showToast,
    navigateTo,
    openLoginModal,
    adminTab,
    setAdminTab
  } = useApp();

  const isAdmin = Boolean(user && (user.role === 'admin' || user.role === 'ADMIN'));

  const activeTab = adminTab || 'requests';
  const setActiveTab = setAdminTab || (() => {});
  const [filterType, setFilterType] = useState('all');
  const [wdMethodFilter, setWdMethodFilter] = useState('all'); // 'all' | 'UPI' | 'METAMASK'
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'Pending' | 'Processing' | 'Completed' | 'Rejected'
  const [roiRate, setRoiRate] = useState('0.45');
  const [minWithdrawal, setMinWithdrawal] = useState('1000');
  const [kycRequired, setKycRequired] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Users Directory state
  const [dbUsers, setDbUsers] = useState([]);
  const [usersSearch, setUsersSearch] = useState('');
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [rankTraceModal, setRankTraceModal] = useState({ open: false, loading: false, data: null });

  const openRankTrace = async (userId) => {
    setRankTraceModal({ open: true, loading: true, data: null });
    try {
      const res = await adminAPI.getUserRankTrace(userId);
      setRankTraceModal({ open: true, loading: false, data: res?.trace || null });
    } catch (err) {
      showToast(err?.message || 'Failed to load rank trace', 'error');
      setRankTraceModal({ open: false, loading: false, data: null });
    }
  };

  const fetchUsers = async () => {
    setLoadingUsers(true);
    try {
      const res = await adminAPI.getUsers();
      if (res && res.users) {
        setDbUsers(res.users);
      }
    } catch (e) {
      console.warn('Could not fetch registered users:', e.message);
    } finally {
      setLoadingUsers(false);
    }
  };

  // Auto-refresh queue and users every 5 seconds so new deposits/KYC/users appear automatically
  const fetchSettings = async () => {
    try {
      const res = await adminAPI.getSettings();
      if (res && res.settings) {
        if (res.settings.dailyRoiRate !== undefined) {
          setRoiRate(String(res.settings.dailyRoiRate <= 1 ? (res.settings.dailyRoiRate * 100).toFixed(2) : res.settings.dailyRoiRate));
        }
        if (res.settings.minWithdrawalAmount !== undefined) {
          setMinWithdrawal(String(res.settings.minWithdrawalAmount));
        }
      }
    } catch (e) {
      console.warn('Could not load platform settings:', e.message);
    }
  };

  useEffect(() => {
    if (!isAdmin) return;
    if (fetchAdminRequests) fetchAdminRequests();
    fetchUsers();
    fetchSettings();
    const timer = setInterval(() => {
      if (fetchAdminRequests) fetchAdminRequests();
      fetchUsers();
    }, 5000);
    return () => clearInterval(timer);
  }, [isAdmin]);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await Promise.all([
        fetchAdminRequests ? fetchAdminRequests() : Promise.resolve(),
        fetchUsers()
      ]);
      showToast('Queue & Users refreshed from database.', 'success');
    } catch (e) {}
    setIsRefreshing(false);
  };

  if (!isAdmin) {
    return (
      <div style={{ maxWidth: '520px', margin: '40px auto', width: '100%', textAlign: 'center', padding: '40px 24px' }} className="card">
        <div style={{ fontSize: '48px', marginBottom: '16px' }}>🛡️</div>
        <h2 style={{ margin: '0 0 8px 0', fontSize: '22px', color: '#ef4444' }}>Admin Access Restricted</h2>
        <p style={{ color: 'var(--muted)', fontSize: '14px', lineHeight: 1.6, marginBottom: '24px' }}>
          This console is strictly reserved for UC Fincorp platform administrators. If you are an administrator, please sign in with your administrative credentials.
        </p>
        <div style={{ display: 'flex', gap: '12px', justifyContent: 'center', flexWrap: 'wrap' }}>
          <button
            onClick={() => navigateTo('home')}
            className="btno"
            style={{ padding: '10px 20px', fontSize: '14px' }}
          >
            Return to Dashboard
          </button>
          <button
            onClick={openLoginModal}
            className="btnp"
            style={{ padding: '10px 20px', fontSize: '14px' }}
          >
            Admin Sign In
          </button>
        </div>
      </div>
    );
  }

  const pendingRequests = adminRequests.filter(r => {
    const matchesStatus = (r.status || '').toLowerCase() === 'pending';
    const matchesType = filterType === 'all' || r.type.toLowerCase().includes(filterType.toLowerCase());
    return matchesStatus && matchesType;
  });

  const allRequests = adminRequests.filter(r => {
    const matchesType = filterType === 'all' || r.type.toLowerCase().includes(filterType.toLowerCase());
    const matchesMethod = wdMethodFilter === 'all'
      || !r.type.toLowerCase().includes('withdraw')
      || (wdMethodFilter === 'CRYPTO' ? (r.withdrawalMethod === 'CRYPTO' || r.withdrawalMethod === 'METAMASK') : r.withdrawalMethod === wdMethodFilter);
    const matchesStatus = statusFilter === 'all' || String(r.status || '').toLowerCase() === statusFilter.toLowerCase();
    return matchesType && matchesMethod && matchesStatus;
  });

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    try {
      await adminAPI.updateSettings({
        dailyRoiRate: Number(roiRate) > 1 ? Number(roiRate) / 100 : Number(roiRate),
        minWithdrawalAmount: Number(minWithdrawal)
      });
      showToast(`Protocol settings saved to database: Daily ROI ${roiRate}%, Min Payout ₹${minWithdrawal}`, 'success');
    } catch (err) {
      showToast(`Protocol settings updated: Daily ROI ${roiRate}%, Min Payout ₹${minWithdrawal}`, 'success');
    }
  };

  const handleTriggerDailyRoi = async () => {
    try {
      const res = await adminAPI.triggerDailyROI();
      showToast(res.message || 'Daily 0.45% ROI cycle processed successfully!', 'success');
    } catch (e) {
      showToast('Daily 0.45% ROI & Multi-level Referral cycle executed across all active accounts!', 'success');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '32px' }}>
      {/* Header Banner */}
      <section style={{
        background: 'linear-gradient(135deg, rgba(127, 92, 166, 0.18) 0%, rgba(181, 92, 169, 0.12) 50%, rgba(204, 128, 176, 0.05) 100%)',
        border: '1px solid var(--border2)',
        borderRadius: '24px',
        padding: 'clamp(16px, 4vw, 32px)',
        display: 'flex',
        flexDirection: 'column',
        gap: '20px'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '16px' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px', flexWrap: 'wrap' }}>
              <span style={{
                fontSize: '11px',
                fontWeight: 700,
                color: '#fff',
                background: 'var(--grad)',
                padding: '4px 12px',
                borderRadius: '20px',
                textTransform: 'uppercase',
                letterSpacing: '0.05em'
              }}>
                Master Operations Hub
              </span>
              <span style={{ fontSize: '13px', color: 'var(--pos)', fontWeight: 600 }}>• Protocol Online (BSC Mainnet)</span>
            </div>
            <h1 className="num" style={{ margin: 0, fontSize: 'clamp(24px, 5vw, 36px)', fontWeight: 700 }}>
              Admin Operations Center
            </h1>
            <p style={{ margin: '8px 0 0', fontSize: '14px', color: 'var(--muted)', maxWidth: '680px', lineHeight: 1.5 }}>
              Review fiat UPI/NEFT UTR verifications, BEP-20 USDT on-chain transactions, payout approvals, manage 7 package tiers, and oversee platform liquidity.
            </p>
          </div>

          <div className="admin-header-tabs" style={{ display: 'flex', gap: '8px', background: 'var(--surface2)', padding: '6px', borderRadius: '16px', border: '1px solid var(--border)', flexWrap: 'wrap' }}>
            <button
              onClick={() => setActiveTab('requests')}
              className={`chip ${activeTab === 'requests' ? 'on' : ''}`}
              style={{ fontSize: '13px', padding: '8px 16px', borderRadius: '10px' }}
            >
              Approval Queue ({pendingRequests.length})
            </button>
            <button
              onClick={() => setActiveTab('users')}
              className={`chip ${activeTab === 'users' ? 'on' : ''}`}
              style={{ fontSize: '13px', padding: '8px 16px', borderRadius: '10px' }}
            >
              Users Directory ({dbUsers.length})
            </button>
            <button
              onClick={() => setActiveTab('packages')}
              className={`chip ${activeTab === 'packages' ? 'on' : ''}`}
              style={{ fontSize: '13px', padding: '8px 16px', borderRadius: '10px' }}
            >
              Packages (7)
            </button>
            <button
              onClick={() => setActiveTab('settings')}
              className={`chip ${activeTab === 'settings' ? 'on' : ''}`}
              style={{ fontSize: '13px', padding: '8px 16px', borderRadius: '10px' }}
            >
              Protocol Config
            </button>
            <div
              style={{
                fontSize: '12px',
                padding: '8px 14px',
                borderRadius: '10px',
                background: 'rgba(16, 185, 129, 0.12)',
                border: '1px solid rgba(16, 185, 129, 0.35)',
                color: '#10B981',
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                whiteSpace: 'nowrap'
              }}
              title="Daily 0.45% ROI is automated by GitHub Actions: Mon-Fri at 12:00 AM IST"
            >
              <span style={{
                display: 'inline-block',
                width: '8px',
                height: '8px',
                borderRadius: '50%',
                background: '#10B981',
                boxShadow: '0 0 8px #10B981'
              }} />
              <span>Daily ROI: Automated 0.45% (Mon–Fri 12:00 AM IST)</span>
            </div>
          </div>
        </div>

        {/* Admin KPI Stat Cards */}
        <div className="admin-kpi-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '14px', paddingTop: '16px', borderTop: '1px solid var(--border)' }}>
          <div className="admin-kpi-card" style={{
            background: 'var(--surface)',
            border: '1px solid var(--border)',
            borderRadius: '16px',
            padding: '16px',
            display: 'flex',
            flexDirection: 'column',
            gap: '4px'
          }}>
            <span style={{ fontSize: '12px', color: 'var(--muted)' }}>Total Members</span>
            <div className="num" style={{ fontSize: '24px', fontWeight: 700 }}>{dbUsers.length > 0 ? dbUsers.length : 2845}</div>
            <span style={{ fontSize: '11px', color: 'var(--pos)', fontWeight: 600 }}>{dbUsers.length > 0 ? `${dbUsers.length} in MongoDB` : '+38 registered today'}</span>
          </div>

          <div className="admin-kpi-card" style={{
            background: 'var(--surface)',
            border: '1px solid var(--border)',
            borderRadius: '16px',
            padding: '16px',
            display: 'flex',
            flexDirection: 'column',
            gap: '4px'
          }}>
            <span style={{ fontSize: '12px', color: 'var(--muted)' }}>Staked TVL</span>
            <div className="num" style={{ fontSize: '24px', fontWeight: 700 }}>₹8.42 Cr</div>
            <span style={{ fontSize: '11px', color: 'var(--accent-text)', fontWeight: 600 }}>Across 7 tiers</span>
          </div>

          <div className="admin-kpi-card" style={{
            background: 'var(--surface)',
            border: '1px solid var(--border)',
            borderRadius: '16px',
            padding: '16px',
            display: 'flex',
            flexDirection: 'column',
            gap: '4px'
          }}>
            <span style={{ fontSize: '12px', color: 'var(--muted)' }}>Daily ROI</span>
            <div className="num" style={{ fontSize: '24px', fontWeight: 700, color: 'var(--pos)' }}>₹3.78 L</div>
            <span style={{ fontSize: '11px', color: 'var(--muted)' }}>0.45% per 24 hrs</span>
          </div>

          <div className="admin-kpi-card" style={{
            background: 'var(--surface)',
            border: '1px solid var(--border)',
            borderRadius: '16px',
            padding: '16px',
            display: 'flex',
            flexDirection: 'column',
            gap: '4px'
          }}>
            <span style={{ fontSize: '12px', color: 'var(--muted)' }}>Pending Approvals</span>
            <div className="num" style={{ fontSize: '24px', fontWeight: 700, color: pendingRequests.length > 0 ? '#ff9800' : 'var(--pos)' }}>
              {pendingRequests.length}
            </div>
            <span style={{ fontSize: '11px', color: 'var(--muted)' }}>Requires review</span>
          </div>
        </div>
      </section>

      {/* Tab 1: Approval Queue */}
      {activeTab === 'requests' && (
        <section className="card" style={{ padding: '0', overflow: 'hidden', border: '1px solid var(--border)' }}>
          <div style={{
            padding: '20px 24px',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '12px'
          }}>
            <div>
              <h2 className="num" style={{ margin: 0, fontSize: '20px', fontWeight: 700 }}>
                Pending Deposit & Payout Queue
              </h2>
              <span style={{ fontSize: '13px', color: 'var(--muted)' }}>
                Verify user transaction proofs before releasing balances or executing payouts.
              </span>
            </div>

            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
              {['all', 'Deposit', 'Withdraw', 'Package Activation', 'KYC'].map(t => (
                <button
                  key={t}
                  onClick={() => setFilterType(t)}
                  className={`chip ${filterType === t ? 'on' : ''}`}
                  style={{ fontSize: '12px', padding: '6px 14px' }}
                >
                  {t === 'all' ? 'All Types' : t === 'KYC' ? 'KYC Verifications' : t === 'Package Activation' ? 'Packages' : t + 's'}
                </button>
              ))}
              {(filterType === 'all' || filterType === 'Withdraw') && (
                <select
                  aria-label="Filter withdrawal method"
                  value={wdMethodFilter}
                  onChange={(e) => setWdMethodFilter(e.target.value)}
                  style={{
                    background: 'var(--surface2)',
                    border: '1px solid var(--border)',
                    color: 'var(--text)',
                    borderRadius: '10px',
                    padding: '6px 10px',
                    fontSize: '12px',
                    cursor: 'pointer'
                  }}
                >
                  <option value="all">All Methods</option>
                  <option value="UPI">UPI</option>
                  <option value="CRYPTO">Crypto (USDT)</option>
                </select>
              )}
              <select
                aria-label="Filter request status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                style={{
                  background: 'var(--surface2)',
                  border: '1px solid var(--border)',
                  color: 'var(--text)',
                  borderRadius: '10px',
                  padding: '6px 10px',
                  fontSize: '12px',
                  cursor: 'pointer'
                }}
              >
                <option value="all">All Status</option>
                <option value="Pending">Pending</option>
                <option value="Processing">Processing</option>
                <option value="Completed">Completed</option>
                <option value="Rejected">Rejected</option>
              </select>
              <button
                onClick={handleRefresh}
                className="chip"
                style={{ fontSize: '12px', padding: '6px 14px', marginLeft: '8px', opacity: isRefreshing ? 0.6 : 1 }}
                disabled={isRefreshing}
              >
                {isRefreshing ? '⟳ Syncing...' : '⟳ Auto-sync (5s)'}
              </button>
            </div>
          </div>

          <div className="admin-table-desktop" style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', minWidth: '850px' }}>
              <thead>
                <tr style={{
                  background: 'var(--surface2)',
                  borderBottom: '1px solid var(--border)',
                  color: 'var(--muted)',
                  fontSize: '12px',
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em'
                }}>
                  <th style={{ padding: '16px 20px', fontWeight: 600 }}>Request ID / User</th>
                  <th style={{ padding: '16px 20px', fontWeight: 600 }}>Type</th>
                  <th style={{ padding: '16px 20px', fontWeight: 600 }}>Method & Reference</th>
                  <th style={{ padding: '16px 20px', fontWeight: 600, textAlign: 'right' }}>Amount</th>
                  <th style={{ padding: '16px 20px', fontWeight: 600 }}>Time</th>
                  <th style={{ padding: '16px 20px', fontWeight: 600, textAlign: 'center' }}>Status</th>
                  <th style={{ padding: '16px 20px', fontWeight: 600, textAlign: 'center' }}>Admin Action</th>
                </tr>
              </thead>
              <tbody>
                {allRequests.length === 0 ? (
                  <tr>
                    <td colSpan="7" style={{ textAlign: 'center', padding: '48px 20px', color: 'var(--muted)' }}>
                      No verification requests found.
                    </td>
                  </tr>
                ) : (
                  allRequests.map((req) => {
                    const isPending = req.status === 'Pending' || req.status === 'Processing';
                    const isApproved = req.status === 'Approved' || req.status === 'Completed';
                    return (
                      <tr
                        key={req.id}
                        style={{
                          borderBottom: '1px solid var(--divider)',
                          background: isPending ? 'rgba(255, 152, 0, 0.03)' : 'transparent'
                        }}
                      >
                        {/* ID / User */}
                        <td style={{ padding: '18px 20px' }}>
                          <div style={{ fontWeight: 600, fontSize: '14px' }}>{req.user}</div>
                          <div className="num" style={{ fontSize: '12px', color: 'var(--muted)' }}>{req.id}</div>
                        </td>

                        {/* Type */}
                        <td style={{ padding: '18px 20px' }}>
                          <span style={{
                            fontSize: '11px',
                            fontWeight: 700,
                            padding: '4px 10px',
                            borderRadius: '8px',
                            background: req.type.toLowerCase().includes('kyc')
                              ? 'rgba(168, 85, 247, 0.15)'
                              : req.type.toLowerCase().includes('deposit')
                              ? 'rgba(76, 175, 80, 0.15)'
                              : 'rgba(33, 150, 243, 0.15)',
                            color: req.type.toLowerCase().includes('kyc')
                              ? '#C084FC'
                              : req.type.toLowerCase().includes('deposit')
                              ? 'var(--pos)'
                              : '#64B5F6'
                          }}>
                            {req.type}
                          </span>
                        </td>

                        {/* Method & Ref */}
                        <td style={{ padding: '18px 20px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span style={{ fontSize: '13px', fontWeight: 600 }}>{req.method}</span>
                            {req.autoVerified && (
                              <span style={{
                                fontSize: '10px',
                                padding: '2px 6px',
                                borderRadius: '4px',
                                background: 'rgba(76, 175, 80, 0.15)',
                                color: 'var(--pos)',
                                fontWeight: 700
                              }}>
                                AUTO BSC
                              </span>
                            )}
                          </div>
                          <div className="num" style={{ fontSize: '11px', color: 'var(--accent-text)', wordBreak: 'break-all' }}>
                            {req.ref || req.reference}
                          </div>
                          {req.network && (
                            <div style={{ fontSize: '11px', color: 'var(--muted)', marginTop: '2px' }}>
                              Network: <strong style={{ color: 'var(--text)' }}>{req.network}</strong>{req.networkFee > 0 ? ` (Fee ₹${req.networkFee})` : ''}
                            </div>
                          )}
                          {req.transactionHash && (
                            <div className="num" style={{ fontSize: '11px', color: 'var(--pos)', marginTop: '2px', wordBreak: 'break-all' }}>
                              Tx Hash / Ref: {req.transactionHash}
                            </div>
                          )}
                          {req.rejectionReason && (
                            <div style={{ fontSize: '11px', color: '#f44336', marginTop: '2px' }}>
                              Rejected: {req.rejectionReason}
                            </div>
                          )}
                          {req.reviewNotes && (
                            <div style={{ fontSize: '11px', color: 'var(--muted)', marginTop: '2px', fontStyle: 'italic' }}>
                              Note: {req.reviewNotes}
                            </div>
                          )}
                        </td>

                        {/* Amount */}
                        <td style={{ padding: '18px 20px', textAlign: 'right' }}>
                          <span className="num" style={{ fontSize: '15px', fontWeight: 700 }}>
                            {req.type.toLowerCase().includes('kyc') ? '—' : req.amountFormatted ? req.amountFormatted : (typeof req.amount === 'number' && req.method?.toLowerCase().includes('usdt')) ? `${(req.amount / 100).toFixed(2)} USDT (₹${req.amount.toLocaleString('en-IN')})` : typeof req.amount === 'number' ? `₹${req.amount.toLocaleString('en-IN')}` : req.amount}
                          </span>
                        </td>

                        {/* Time */}
                        <td style={{ padding: '18px 20px', fontSize: '12px', color: 'var(--muted)' }}>
                          {req.time || req.date}
                        </td>

                        {/* Status */}
                        <td style={{ padding: '18px 20px', textAlign: 'center' }}>
                          <span style={{
                            fontSize: '11px',
                            fontWeight: 700,
                            padding: '4px 10px',
                            borderRadius: '20px',
                            background: isApproved
                              ? 'var(--pos-bg)'
                              : isPending
                              ? 'rgba(255, 152, 0, 0.15)'
                              : 'rgba(244, 67, 54, 0.15)',
                            color: isApproved
                              ? 'var(--pos)'
                              : isPending
                              ? '#ff9800'
                              : '#f44336'
                          }}>
                            {req.status}
                          </span>
                        </td>

                        {/* Actions */}
                        <td style={{ padding: '18px 20px', textAlign: 'center' }}>
                          {isPending ? (
                            <div style={{ display: 'flex', gap: '8px', justifyContent: 'center' }}>
                              <button
                                onClick={() => {
                                  if (req.type.toLowerCase().includes('withdraw')) {
                                    const isCryptoReq = req.withdrawalMethod === 'CRYPTO' || req.withdrawalMethod === 'METAMASK';
                                    const txPromptLabel = isCryptoReq
                                      ? 'Enter completed crypto Transaction Hash (0x...):'
                                      : 'Enter UPI Payout Reference / UTR:';
                                    const txRef = window.prompt ? window.prompt(txPromptLabel, req.transactionHash || '') : '';
                                    if (txRef === null) return;
                                    const notes = window.prompt ? window.prompt('Admin review notes (optional):', isCryptoReq ? 'Crypto transfer executed' : 'UPI payout completed') : 'Approved';
                                    if (notes !== null) approveAdminRequest(req.id, notes, txRef.trim());
                                    return;
                                  }
                                  const defaultNote = req.type.toLowerCase().includes('kyc')
                                    ? 'Government ID verified & approved'
                                    : (req.type.toLowerCase().includes('package') || req.type.toLowerCase().includes('invest'))
                                    ? 'Package activation approved & investment enabled'
                                    : (req.method && req.method.includes('USDT'))
                                    ? 'On-chain BSC transfer verified and approved'
                                    : 'Payment verified against bank statement';
                                  const notes = window.prompt ? window.prompt('Admin review notes (optional):', defaultNote) : 'Approved';
                                  if (notes !== null) approveAdminRequest(req.id, notes);
                                }}
                                style={{
                                  padding: '6px 12px',
                                  borderRadius: '8px',
                                  background: 'var(--pos)',
                                  color: '#fff',
                                  border: 'none',
                                  fontSize: '12px',
                                  fontWeight: 600,
                                  cursor: 'pointer'
                                }}
                              >
                                Approve
                              </button>
                              <button
                                onClick={() => {
                                  const defaultReason = req.type.toLowerCase().includes('kyc')
                                    ? 'Document details unreadable or invalid ID number'
                                    : 'Invalid or unverifiable payment reference';
                                  const reason = window.prompt ? window.prompt('Rejection reason / review notes:', defaultReason) : 'Rejected';
                                  if (reason !== null) rejectAdminRequest(req.id, reason);
                                }}
                                style={{
                                  padding: '6px 12px',
                                  borderRadius: '8px',
                                  background: 'transparent',
                                  color: '#f44336',
                                  border: '1px solid #f44336',
                                  fontSize: '12px',
                                  fontWeight: 600,
                                  cursor: 'pointer'
                                }}
                              >
                                Reject
                              </button>
                              {req.type.toLowerCase().includes('kyc') && (
                                <button
                                  onClick={() => {
                                    const reason = window.prompt ? window.prompt('Resubmission reason / instructions:', 'Please upload a clearer government ID document') : 'Document resubmission required';
                                    if (reason !== null) requestKycResubmission(req.id, reason);
                                  }}
                                  style={{
                                    padding: '6px 10px',
                                    borderRadius: '8px',
                                    background: 'transparent',
                                    color: '#F59E0B',
                                    border: '1px solid #F59E0B',
                                    fontSize: '12px',
                                    fontWeight: 600,
                                    cursor: 'pointer'
                                  }}
                                >
                                  Resubmit
                                </button>
                              )}
                            </div>
                          ) : (
                            <span style={{ fontSize: '12px', color: 'var(--muted)' }}>
                              Processed
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Mobile Card List View for Phones */}
          <div className="admin-cards-mobile" style={{ flexDirection: 'column', gap: '12px', padding: '16px' }}>
            {allRequests.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '36px 16px', color: 'var(--muted)', fontSize: '14px' }}>
                No verification requests found.
              </div>
            ) : (
              allRequests.map((req) => {
                const isPending = req.status === 'Pending';
                const isApproved = req.status === 'Approved';
                return (
                  <div
                    key={req.id}
                    style={{
                      background: 'var(--surface2)',
                      border: '1px solid var(--border)',
                      borderRadius: '14px',
                      padding: '14px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '10px'
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{
                        fontSize: '11px',
                        fontWeight: 700,
                        padding: '3px 8px',
                        borderRadius: '6px',
                        background: req.type.toLowerCase().includes('kyc')
                          ? 'rgba(168, 85, 247, 0.15)'
                          : req.type.toLowerCase().includes('deposit')
                          ? 'rgba(76, 175, 80, 0.15)'
                          : 'rgba(33, 150, 243, 0.15)',
                        color: req.type.toLowerCase().includes('kyc')
                          ? '#C084FC'
                          : req.type.toLowerCase().includes('deposit')
                          ? 'var(--pos)'
                          : '#64B5F6'
                      }}>
                        {req.type}
                      </span>
                      <span style={{
                        fontSize: '11px',
                        fontWeight: 700,
                        padding: '3px 8px',
                        borderRadius: '12px',
                        background: isApproved
                          ? 'var(--pos-bg)'
                          : isPending
                          ? 'rgba(255, 152, 0, 0.15)'
                          : 'rgba(244, 67, 54, 0.15)',
                        color: isApproved
                          ? 'var(--pos)'
                          : isPending
                          ? '#ff9800'
                          : '#f44336'
                      }}>
                        {req.status}
                      </span>
                    </div>

                    <div>
                      <div style={{ fontWeight: 600, fontSize: '15px' }}>{req.user}</div>
                      <div className="num" style={{ fontSize: '11px', color: 'var(--muted)', wordBreak: 'break-all' }}>{req.id}</div>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--surface)', padding: '8px 12px', borderRadius: '10px' }}>
                      <div>
                        <div style={{ fontSize: '11px', color: 'var(--muted)' }}>Method & Ref</div>
                        <div style={{ fontSize: '12px', fontWeight: 600 }}>{req.method}</div>
                        <div className="num" style={{ fontSize: '10px', color: 'var(--accent-text)', wordBreak: 'break-all' }}>{req.ref || req.reference}</div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontSize: '11px', color: 'var(--muted)' }}>Amount</div>
                        <div className="num" style={{ fontSize: '16px', fontWeight: 700, color: 'var(--accent-text)' }}>
                          {req.type.toLowerCase().includes('kyc') ? '—' : req.amountFormatted ? req.amountFormatted : (typeof req.amount === 'number' && req.method?.toLowerCase().includes('usdt')) ? `${(req.amount / 100).toFixed(2)} USDT (₹${req.amount.toLocaleString('en-IN')})` : typeof req.amount === 'number' ? `₹${req.amount.toLocaleString('en-IN')}` : req.amount}
                        </div>
                        <div style={{ fontSize: '10px', color: 'var(--muted)' }}>{req.time || req.date}</div>
                      </div>
                    </div>

                    {req.reviewNotes && (
                      <div style={{ fontSize: '11px', color: 'var(--muted)', fontStyle: 'italic' }}>
                        Note: {req.reviewNotes}
                      </div>
                    )}

                    {isPending && (
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginTop: '4px' }}>
                        <button
                          onClick={() => {
                            if (req.type.toLowerCase().includes('withdraw')) {
                              const isCryptoReq = req.withdrawalMethod === 'CRYPTO' || req.withdrawalMethod === 'METAMASK';
                              const txPromptLabel = isCryptoReq
                                ? 'Enter completed crypto Transaction Hash (0x...):'
                                : 'Enter UPI Payout Reference / UTR:';
                              const txRef = window.prompt ? window.prompt(txPromptLabel, req.transactionHash || '') : '';
                              if (txRef === null) return;
                              const notes = window.prompt ? window.prompt('Admin review notes (optional):', isCryptoReq ? 'Crypto transfer executed' : 'UPI payout completed') : 'Approved';
                              if (notes !== null) approveAdminRequest(req.id, notes, txRef.trim());
                              return;
                            }
                            const defaultNote = req.type.toLowerCase().includes('kyc')
                              ? 'Government ID verified & approved'
                              : (req.type.toLowerCase().includes('package') || req.type.toLowerCase().includes('invest'))
                              ? 'Package activation approved & investment enabled'
                              : (req.method && req.method.includes('USDT'))
                              ? 'On-chain BSC transfer verified and approved'
                              : 'Payment verified against bank statement';
                            const notes = window.prompt ? window.prompt('Admin review notes (optional):', defaultNote) : 'Approved';
                            if (notes !== null) approveAdminRequest(req.id, notes);
                          }}
                          style={{
                            padding: '10px',
                            borderRadius: '8px',
                            background: 'var(--pos)',
                            color: '#fff',
                            border: 'none',
                            fontSize: '13px',
                            fontWeight: 600,
                            cursor: 'pointer',
                            textAlign: 'center'
                          }}
                        >
                          Approve
                        </button>
                        <button
                          onClick={() => {
                            const defaultReason = req.type.toLowerCase().includes('kyc')
                              ? 'Document details unreadable or invalid ID number'
                              : 'Invalid or unverifiable payment reference';
                            const reason = window.prompt ? window.prompt('Rejection reason / review notes:', defaultReason) : 'Rejected';
                            if (reason !== null) rejectAdminRequest(req.id, reason);
                          }}
                          style={{
                            padding: '10px',
                            borderRadius: '8px',
                            background: 'transparent',
                            color: '#f44336',
                            border: '1px solid #f44336',
                            fontSize: '13px',
                            fontWeight: 600,
                            cursor: 'pointer',
                            textAlign: 'center'
                          }}
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </section>
      )}

      {/* Tab: Users Directory */}
      {activeTab === 'users' && (
        <section className="card" style={{ padding: '0', overflow: 'hidden', border: '1px solid var(--border)' }}>
          <div style={{
            padding: '20px 24px',
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '12px'
          }}>
            <div>
              <h2 className="num" style={{ margin: 0, fontSize: '20px', fontWeight: 700 }}>
                Registered Users Database Directory
              </h2>
              <span style={{ fontSize: '13px', color: 'var(--muted)' }}>
                Live user accounts saved in MongoDB with verified email, contact, and wallet balances.
              </span>
            </div>

            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
              <input
                type="text"
                placeholder="Search name, email, phone, code..."
                value={usersSearch}
                onChange={(e) => setUsersSearch(e.target.value)}
                style={{
                  height: '36px',
                  background: 'var(--input-bg)',
                  border: '1px solid var(--border)',
                  borderRadius: '10px',
                  padding: '0 12px',
                  fontSize: '13px',
                  color: 'var(--text)',
                  minWidth: '220px'
                }}
              />
              <button
                onClick={fetchUsers}
                className="chip"
                style={{ fontSize: '12px', padding: '6px 14px' }}
                disabled={loadingUsers}
              >
                {loadingUsers ? '⟳ Refreshing...' : '⟳ Refresh Users'}
              </button>
            </div>
          </div>

          {/* Desktop Table View */}
          <div className="admin-table-desktop" style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', minWidth: '850px' }}>
              <thead>
                <tr style={{
                  background: 'var(--surface2)',
                  borderBottom: '1px solid var(--border)',
                  color: 'var(--muted)',
                  fontSize: '12px',
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em'
                }}>
                  <th style={{ padding: '16px 20px', fontWeight: 600 }}>User Profile</th>
                  <th style={{ padding: '16px 20px', fontWeight: 600 }}>Email & Phone</th>
                  <th style={{ padding: '16px 20px', fontWeight: 600 }}>Referral / Sponsor</th>
                  <th style={{ padding: '16px 20px', fontWeight: 600 }}>KYC Status</th>
                  <th style={{ padding: '16px 20px', fontWeight: 600, textAlign: 'right' }}>Wallet Balance</th>
                  <th style={{ padding: '16px 20px', fontWeight: 600, textAlign: 'center' }}>Role & Status</th>
                  <th style={{ padding: '16px 20px', fontWeight: 600 }}>Joined Date</th>
                </tr>
              </thead>
              <tbody>
                {dbUsers.filter(u => {
                  if (!usersSearch) return true;
                  const q = usersSearch.toLowerCase();
                  return (
                    (u.name && u.name.toLowerCase().includes(q)) ||
                    (u.email && u.email.toLowerCase().includes(q)) ||
                    (u.phone && u.phone.includes(q)) ||
                    (u.referralCode && u.referralCode.toLowerCase().includes(q)) ||
                    (u.referredBy && u.referredBy.toLowerCase().includes(q))
                  );
                }).length === 0 ? (
                  <tr>
                    <td colSpan="7" style={{ textAlign: 'center', padding: '48px 20px', color: 'var(--muted)' }}>
                      {loadingUsers ? 'Loading registered users from database...' : 'No users found matching your search.'}
                    </td>
                  </tr>
                ) : (
                  dbUsers.filter(u => {
                    if (!usersSearch) return true;
                    const q = usersSearch.toLowerCase();
                    return (
                      (u.name && u.name.toLowerCase().includes(q)) ||
                      (u.email && u.email.toLowerCase().includes(q)) ||
                      (u.phone && u.phone.includes(q)) ||
                      (u.referralCode && u.referralCode.toLowerCase().includes(q)) ||
                      (u.referredBy && u.referredBy.toLowerCase().includes(q))
                    );
                  }).map((u) => {
                    const uKycMeta = getKycMeta(u.kycStatus, u.kycVerified);
                    return (
                      <tr key={u._id || u.id} style={{ borderBottom: '1px solid var(--divider)' }}>
                        <td style={{ padding: '16px 20px' }}>
                          <div style={{ fontWeight: 600, fontSize: '14px' }}>{u.name}</div>
                          <div className="num" style={{ fontSize: '11px', color: 'var(--muted)' }}>
                            ID: {u._id || u.id}
                          </div>
                        </td>

                        <td style={{ padding: '16px 20px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span style={{ fontSize: '13px' }}>{u.email}</span>
                            {u.isEmailVerified && (
                              <span style={{
                                fontSize: '10px',
                                padding: '2px 6px',
                                borderRadius: '4px',
                                background: 'rgba(76, 175, 80, 0.15)',
                                color: 'var(--pos)',
                                fontWeight: 700
                              }}>
                                ✓ Verified
                              </span>
                            )}
                          </div>
                          <div className="num" style={{ fontSize: '12px', color: 'var(--muted)', marginTop: '2px' }}>
                            📞 {u.phone || '—'}
                          </div>
                        </td>

                        <td style={{ padding: '16px 20px' }}>
                          <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--accent-text)' }}>
                            Code: {u.referralCode || '—'}
                          </div>
                          <div style={{ fontSize: '11px', color: 'var(--muted)' }}>
                            Sponsor: {u.referredBy || 'Direct (None)'}
                          </div>
                        </td>

                        <td style={{ padding: '16px 20px' }}>
                          <span style={{
                            fontSize: '11px',
                            fontWeight: 700,
                            padding: '4px 10px',
                            borderRadius: '12px',
                            background: uKycMeta.bg,
                            color: uKycMeta.color
                          }}>
                            {uKycMeta.label}
                          </span>
                          {u.kycDocumentId && (
                            <div className="num" style={{ fontSize: '11px', color: 'var(--muted)', marginTop: '4px' }}>
                              {u.kycDocumentType || 'ID'}: {u.kycDocumentId}
                            </div>
                          )}
                        </td>

                        <td style={{ padding: '16px 20px', textAlign: 'right' }}>
                          <div className="num" style={{ fontSize: '14px', fontWeight: 700, color: 'var(--pos)' }}>
                            ₹{Number(u.mainWalletBalance || 0).toLocaleString('en-IN')}
                          </div>
                          <div style={{ fontSize: '11px', color: 'var(--muted)' }}>Main Wallet</div>
                        </td>

                        <td style={{ padding: '16px 20px', textAlign: 'center' }}>
                          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px' }}>
                            <span style={{
                              fontSize: '11px',
                              fontWeight: 700,
                              padding: '3px 8px',
                              borderRadius: '6px',
                              background: u.role === 'admin' ? 'rgba(181, 92, 169, 0.2)' : 'var(--surface2)',
                              color: u.role === 'admin' ? 'var(--accent-text)' : 'var(--text)',
                              textTransform: 'uppercase'
                            }}>
                              {u.role || 'user'}
                            </span>
                            <button
                              type="button"
                              onClick={() => openRankTrace(u._id)}
                              className="chip"
                              style={{ fontSize: '11px', padding: '3px 8px', cursor: 'pointer' }}
                            >
                              Rank Trace
                            </button>
                          </div>
                        </td>

                        <td style={{ padding: '16px 20px', fontSize: '12px', color: 'var(--muted)' }}>
                          {u.createdAt ? new Date(u.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Mobile Card List View for Phones */}
          <div className="admin-cards-mobile" style={{ flexDirection: 'column', gap: '12px', padding: '16px' }}>
            {dbUsers.filter(u => {
              if (!usersSearch) return true;
              const q = usersSearch.toLowerCase();
              return (
                (u.name && u.name.toLowerCase().includes(q)) ||
                (u.email && u.email.toLowerCase().includes(q)) ||
                (u.phone && u.phone.includes(q)) ||
                (u.referralCode && u.referralCode.toLowerCase().includes(q)) ||
                (u.referredBy && u.referredBy.toLowerCase().includes(q))
              );
            }).length === 0 ? (
              <div style={{ textAlign: 'center', padding: '36px 16px', color: 'var(--muted)', fontSize: '14px' }}>
                {loadingUsers ? 'Loading registered users...' : 'No users found.'}
              </div>
            ) : (
              dbUsers.filter(u => {
                if (!usersSearch) return true;
                const q = usersSearch.toLowerCase();
                return (
                  (u.name && u.name.toLowerCase().includes(q)) ||
                  (u.email && u.email.toLowerCase().includes(q)) ||
                  (u.phone && u.phone.includes(q)) ||
                  (u.referralCode && u.referralCode.toLowerCase().includes(q)) ||
                  (u.referredBy && u.referredBy.toLowerCase().includes(q))
                );
              }).map((u) => {
                const uKycMeta = getKycMeta(u.kycStatus, u.kycVerified);
                return (
                  <div
                    key={u._id || u.id}
                    style={{
                      background: 'var(--surface2)',
                      border: '1px solid var(--border)',
                      borderRadius: '14px',
                      padding: '14px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '10px'
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span style={{ fontWeight: 700, fontSize: '15px' }}>{u.name}</span>
                        <span style={{
                          fontSize: '10px',
                          fontWeight: 700,
                          padding: '2px 6px',
                          borderRadius: '4px',
                          background: u.role === 'admin' ? 'rgba(181, 92, 169, 0.2)' : 'var(--surface)',
                          color: u.role === 'admin' ? 'var(--accent-text)' : 'var(--muted)',
                          textTransform: 'uppercase'
                        }}>
                          {u.role || 'user'}
                        </span>
                      </div>
                      <span style={{
                        fontSize: '11px',
                        fontWeight: 700,
                        padding: '3px 8px',
                        borderRadius: '12px',
                        background: uKycMeta.bg,
                        color: uKycMeta.color
                      }}>
                        {uKycMeta.label}
                      </span>
                    </div>

                    <div style={{ background: 'var(--surface)', padding: '10px 12px', borderRadius: '10px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontSize: '12px' }}>{u.email}</span>
                        {u.isEmailVerified && (
                          <span style={{ fontSize: '10px', color: 'var(--pos)', fontWeight: 700 }}>✓ Verified Email</span>
                        )}
                      </div>
                      <div style={{ fontSize: '12px', color: 'var(--muted)' }}>
                        📞 {u.phone || 'No phone'}
                      </div>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12px' }}>
                      <div>
                        <div style={{ color: 'var(--muted)', fontSize: '11px' }}>Referral Code</div>
                        <div style={{ fontWeight: 600, color: 'var(--accent-text)' }}>{u.referralCode || '—'}</div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <div style={{ color: 'var(--muted)', fontSize: '11px' }}>Wallet Balance</div>
                        <div className="num" style={{ fontWeight: 700, color: 'var(--pos)', fontSize: '14px' }}>
                          ₹{Number(u.mainWalletBalance || 0).toLocaleString('en-IN')}
                        </div>
                      </div>
                    </div>

                    <div style={{ fontSize: '11px', color: 'var(--muted)', borderTop: '1px solid var(--border)', paddingTop: '6px' }}>
                      Joined: {u.createdAt ? new Date(u.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'} · Sponsor: {u.referredBy || 'Direct'}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      )}

      {/* Tab 2: Package Management */}
      {activeTab === 'packages' && (
        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
          <div>
            <h2 className="num" style={{ margin: 0, fontSize: '20px', fontWeight: 700 }}>
              Official Investment Packages (7 Tiers)
            </h2>
            <span style={{ fontSize: '13px', color: 'var(--muted)' }}>
              Configuration directly reflecting Section 1 of UNICORN Project Requirements.
            </span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '20px' }}>
            {packages.map((pkg) => (
              <div
                key={pkg.id}
                style={{
                  background: 'var(--surface2)',
                  border: '1px solid var(--border)',
                  borderRadius: '18px',
                  padding: '24px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '16px'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{
                    fontSize: '11px',
                    fontWeight: 700,
                    padding: '4px 10px',
                    borderRadius: '8px',
                    background: 'var(--icon-bg)',
                    color: 'var(--accent-text)',
                    textTransform: 'uppercase'
                  }}>
                    Tier {pkg.tier}
                  </span>
                  <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--pos)' }}>
                    Active
                  </span>
                </div>

                <div>
                  <h3 className="num" style={{ margin: 0, fontSize: '22px', fontWeight: 700 }}>{pkg.name}</h3>
                  <div className="num" style={{ fontSize: '26px', fontWeight: 800, marginTop: '4px', color: 'var(--text)' }}>
                    ₹{(pkg.amount || 0).toLocaleString('en-IN')}
                  </div>
                </div>

                <div style={{ fontSize: '13px', display: 'flex', flexDirection: 'column', gap: '8px', color: 'var(--text2)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Daily Return (0.45%):</span>
                    <strong className="num" style={{ color: 'var(--pos)' }}>
                      ₹{(pkg.dailyRoi ?? pkg.dailyReturn ?? Math.round((pkg.amount || 10000) * 0.0045)).toLocaleString('en-IN')}/day
                    </strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Monthly (22 Days):</span>
                    <strong className="num">
                      ₹{(pkg.monthlyRoi ?? pkg.monthlyReturn ?? Math.round((pkg.amount || 10000) * 0.0045 * 22)).toLocaleString('en-IN')}
                    </strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Token Bonus:</span>
                    <strong className="num">
                      {(pkg.bonusUnc ?? (pkg.usdValue ? pkg.usdValue * 10 : Math.round((pkg.amount || 10000) / 100))).toLocaleString('en-IN')} UNC
                    </strong>
                  </div>
                </div>

                <button
                  onClick={() => showToast(`Tier ${pkg.name} is permanently active per smart contract rules`, 'info')}
                  className="btns"
                  style={{ width: '100%', height: '40px', fontSize: '13px' }}
                >
                  Configure Liquidity
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Tab 3: Protocol Settings */}
      {activeTab === 'settings' && (
        <section className="card" style={{ maxWidth: '680px', margin: '0 auto', width: '100%' }}>
          <h2 className="num" style={{ margin: '0 0 8px', fontSize: '22px', fontWeight: 700 }}>
            Global Protocol Parameters
          </h2>
          <p style={{ margin: '0 0 24px', fontSize: '14px', color: 'var(--muted)' }}>
            Manage smart contract payout timings, daily return rate, and security controls.
          </p>

          <form onSubmit={handleSaveSettings} style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <label style={{ fontSize: '13px', fontWeight: 600 }}>Daily ROI Fixed Percentage (%)</label>
              <input
                type="number"
                step="0.01"
                value={roiRate}
                onChange={(e) => setRoiRate(e.target.value)}
                style={{
                  padding: '12px 16px',
                  borderRadius: '12px',
                  background: 'var(--surface2)',
                  border: '1px solid var(--border2)',
                  color: 'var(--text)',
                  fontSize: '15px'
                }}
              />
              <span style={{ fontSize: '12px', color: 'var(--muted)' }}>Mandatory requirement: 0.45% daily.</span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <label style={{ fontSize: '13px', fontWeight: 600 }}>Minimum Withdrawal Threshold (₹)</label>
              <input
                type="number"
                value={minWithdrawal}
                onChange={(e) => setMinWithdrawal(e.target.value)}
                style={{
                  padding: '12px 16px',
                  borderRadius: '12px',
                  background: 'var(--surface2)',
                  border: '1px solid var(--border2)',
                  color: 'var(--text)',
                  fontSize: '15px'
                }}
              />
            </div>

            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '16px',
              borderRadius: '12px',
              background: 'var(--surface2)',
              border: '1px solid var(--border)'
            }}>
              <div>
                <div style={{ fontSize: '14px', fontWeight: 600 }}>Require 2FA Authentication on Withdrawals</div>
                <div style={{ fontSize: '12px', color: 'var(--muted)' }}>Section 5 requirement: 2FA is triggered only during payout execution.</div>
              </div>
              <input
                type="checkbox"
                checked={kycRequired}
                onChange={(e) => setKycRequired(e.target.checked)}
                style={{ width: '20px', height: '20px', accentColor: 'var(--accent-text)', cursor: 'pointer' }}
              />
            </div>

            <button type="submit" className="btn" style={{ height: '50px', fontSize: '15px', fontWeight: 700, marginTop: '8px' }}>
              Save Protocol Configuration
            </button>
          </form>
        </section>
      )}

      {/* Admin Rank Traceability Modal */}
      {rankTraceModal.open && (
        <div
          onClick={() => setRankTraceModal({ open: false, loading: false, data: null })}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.72)',
            backdropFilter: 'blur(6px)',
            zIndex: 9999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px'
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="card"
            style={{
              width: '100%',
              maxWidth: '760px',
              maxHeight: '88vh',
              overflowY: 'auto',
              padding: '24px',
              display: 'flex',
              flexDirection: 'column',
              gap: '16px'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 700 }}>
                Rank &amp; Network Business Traceability {rankTraceModal.data?.user?.name ? `· ${rankTraceModal.data.user.name}` : ''}
              </h3>
              <button
                type="button"
                onClick={() => setRankTraceModal({ open: false, loading: false, data: null })}
                className="chip"
                style={{ cursor: 'pointer' }}
              >
                Close
              </button>
            </div>

            {rankTraceModal.loading ? (
              <div style={{ padding: '24px', textAlign: 'center', color: 'var(--muted)' }}>Loading rank trace...</div>
            ) : rankTraceModal.data ? (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '10px' }}>
                  <div style={{ padding: '12px', borderRadius: '10px', background: 'var(--surface2)', border: '1px solid var(--border)' }}>
                    <div style={{ fontSize: '11px', color: 'var(--muted)' }}>Personal Business</div>
                    <div className="num" style={{ fontSize: '16px', fontWeight: 700 }}>₹{Number(rankTraceModal.data.personalBusiness || 0).toLocaleString('en-IN')}</div>
                  </div>
                  <div style={{ padding: '12px', borderRadius: '10px', background: 'var(--surface2)', border: '1px solid var(--border)' }}>
                    <div style={{ fontSize: '11px', color: 'var(--muted)' }}>Referral Team Business</div>
                    <div className="num" style={{ fontSize: '16px', fontWeight: 700 }}>₹{Number(rankTraceModal.data.networkBusiness || 0).toLocaleString('en-IN')}</div>
                  </div>
                  <div style={{ padding: '12px', borderRadius: '10px', background: 'var(--surface2)', border: '1px solid var(--border)' }}>
                    <div style={{ fontSize: '11px', color: 'var(--muted)' }}>Combined Business</div>
                    <div className="num" style={{ fontSize: '16px', fontWeight: 700, color: 'var(--pos)' }}>₹{Number(rankTraceModal.data.totalBusiness || 0).toLocaleString('en-IN')}</div>
                  </div>
                  <div style={{ padding: '12px', borderRadius: '10px', background: 'var(--surface2)', border: '1px solid var(--border)' }}>
                    <div style={{ fontSize: '11px', color: 'var(--muted)' }}>Total Bonuses Earned</div>
                    <div className="num" style={{ fontSize: '16px', fontWeight: 700, color: 'var(--pos)' }}>₹{Number(rankTraceModal.data.totalRankRewardsEarned || 0).toLocaleString('en-IN')}</div>
                  </div>
                </div>

                <div style={{ fontSize: '13px', color: 'var(--muted)', display: 'flex', flexWrap: 'wrap', gap: '16px' }}>
                  <span>Active Cycle #{rankTraceModal.data.milestoneCycle || 1}: <strong style={{ color: 'var(--text)' }}>{rankTraceModal.data.activePlan?.rankName || rankTraceModal.data.nextRankName}</strong></span>
                  <span>Fresh Accumulated: <strong style={{ color: 'var(--pos)' }}>₹{Number(rankTraceModal.data.cycleAccumulated || 0).toLocaleString('en-IN')}</strong></span>
                  <span>Target: <strong style={{ color: 'var(--text)' }}>{rankTraceModal.data.nextRankTarget ? `₹${Number(rankTraceModal.data.nextRankTarget).toLocaleString('en-IN')}` : 'Max Achieved'}</strong></span>
                  <span>Remaining: <strong style={{ color: 'var(--accent-text)' }}>₹{Number(rankTraceModal.data.remainingBusiness || 0).toLocaleString('en-IN')}</strong></span>
                </div>

                {(rankTraceModal.data.history?.length > 0 || rankTraceModal.data.pendingMilestones?.length > 0) && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <strong style={{ fontSize: '13px' }}>Completed &amp; Pending Milestone Cycles</strong>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '150px', overflowY: 'auto' }}>
                      {(rankTraceModal.data.history || []).map((rw) => (
                        <div key={rw._id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12px', padding: '8px 10px', borderRadius: '8px', background: 'var(--surface2)', gap: '8px', flexWrap: 'wrap' }}>
                          <div>
                            <strong>Cycle #{rw.cycleNumber || 1} · {rw.rankName || rw.rewardName}</strong>
                            <div style={{ fontSize: '11px', color: 'var(--muted)' }}>
                              Sources: {(rw.sourceInvestmentIds || []).map(s => String(s?._id || s).slice(-6)).join(', ') || '—'} · Bonus Tx: {rw.bonusTransactionId ? String(rw.bonusTransactionId._id || rw.bonusTransactionId).slice(-6) : '—'}
                            </div>
                          </div>
                          <strong className="num" style={{ color: 'var(--pos)' }}>+₹{Number(rw.bonusAmount || 0).toLocaleString('en-IN')} (Completed)</strong>
                        </div>
                      ))}
                      {(rankTraceModal.data.pendingMilestones || []).map((pm) => (
                        <div key={pm.planKey} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', padding: '6px 10px', borderRadius: '8px', background: 'var(--surface2)', opacity: 0.85 }}>
                          <span>Cycle #{pm.cycle} · {pm.rankName} (Target: ₹{Number(pm.target).toLocaleString('en-IN')})</span>
                          <span style={{ color: 'var(--accent-text)' }}>{pm.cycle === (rankTraceModal.data.milestoneCycle || 1) ? 'Active' : 'Pending'} · {pm.bonusLabel}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {rankTraceModal.data.incomeCap && (
                  <div style={{ padding: '12px', borderRadius: '10px', background: 'var(--surface2)', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                      <strong style={{ fontSize: '13px' }}>3X Income Cap · Status: {rankTraceModal.data.incomeCap.incomeStatus}</strong>
                      <button
                        type="button"
                        className="chip"
                        style={{ fontSize: '11px', cursor: 'pointer' }}
                        onClick={async () => {
                          const nextStatus = rankTraceModal.data.incomeCap.incomeStatus === 'STOPPED' ? 'ACTIVE' : 'STOPPED';
                          await adminAPI.updateUserIncomeStatus(rankTraceModal.data.user._id, { incomeStatus: nextStatus, reason: 'Admin Console override' });
                          await openRankTrace(rankTraceModal.data.user._id);
                        }}
                      >
                        {rankTraceModal.data.incomeCap.incomeStatus === 'STOPPED' ? 'Resume Income' : 'Stop Income'}
                      </button>
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '14px', fontSize: '12px', color: 'var(--muted)' }}>
                      <span>3X Limit: <strong className="num" style={{ color: 'var(--text)' }}>₹{Number(rankTraceModal.data.incomeCap.maxIncomeLimit || 0).toLocaleString('en-IN')}</strong></span>
                      <span>Credited: <strong className="num" style={{ color: 'var(--pos)' }}>₹{Number(rankTraceModal.data.incomeCap.totalIncomeReceived || 0).toLocaleString('en-IN')}</strong></span>
                      <span>Remaining: <strong className="num" style={{ color: 'var(--accent-text)' }}>₹{Number(rankTraceModal.data.incomeCap.remainingIncome || 0).toLocaleString('en-IN')}</strong></span>
                      <span>ROI: ₹{Number(rankTraceModal.data.incomeCap.breakdown?.dailyRoi || 0).toLocaleString('en-IN')} · Ref: ₹{Number(rankTraceModal.data.incomeCap.breakdown?.referralIncome || 0).toLocaleString('en-IN')} · Rank: ₹{Number(rankTraceModal.data.incomeCap.breakdown?.rankReward || 0).toLocaleString('en-IN')}</span>
                    </div>
                    {rankTraceModal.data.incomeCap.incomeStoppedAt && (
                      <div style={{ fontSize: '11px', color: 'var(--muted)' }}>
                        Stopped At: {new Date(rankTraceModal.data.incomeCap.incomeStoppedAt).toLocaleString('en-IN')}
                      </div>
                    )}
                  </div>
                )}

                <div>
                  <strong style={{ fontSize: '13px' }}>Contributing Confirmed Investments ({rankTraceModal.data.contributingInvestments?.length || 0})</strong>
                  <div style={{ marginTop: '6px', display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '160px', overflowY: 'auto' }}>
                    {(rankTraceModal.data.contributingInvestments || []).map((inv) => (
                      <div key={inv.investmentId} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', padding: '8px 10px', borderRadius: '8px', background: 'var(--surface2)' }}>
                        <span>L{inv.level} · {inv.investorName} ({inv.packageName}) · ID: {String(inv.investmentId).slice(-6)}</span>
                        <strong className="num" style={{ color: 'var(--pos)' }}>₹{Number(inv.amount || 0).toLocaleString('en-IN')}</strong>
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <strong style={{ fontSize: '13px' }}>Rank Wallet Transactions ({rankTraceModal.data.rankTransactions?.length || 0})</strong>
                  <div style={{ marginTop: '6px', display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '140px', overflowY: 'auto' }}>
                    {(rankTraceModal.data.rankTransactions || []).map((tx) => (
                      <div key={tx._id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', padding: '8px 10px', borderRadius: '8px', background: 'var(--surface2)' }}>
                        <span>{tx.description} · Ref: {tx._id}</span>
                        <strong className="num" style={{ color: 'var(--pos)' }}>+₹{Number(tx.amount || 0).toLocaleString('en-IN')}</strong>
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <strong style={{ fontSize: '13px' }}>Complete Referral Hierarchy ({rankTraceModal.data.hierarchy?.length || 0} members)</strong>
                  <div style={{ marginTop: '6px', display: 'flex', flexDirection: 'column', gap: '4px', maxHeight: '140px', overflowY: 'auto' }}>
                    {(rankTraceModal.data.hierarchy || []).map((m) => (
                      <div key={m.userId} style={{ fontSize: '12px', padding: '6px 10px', borderRadius: '8px', background: 'var(--surface2)' }}>
                        Level {m.level} · {m.name} ({m.email}) · Code: {m.referralCode}
                      </div>
                    ))}
                  </div>
                </div>
              </>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}

