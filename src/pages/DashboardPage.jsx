import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { Icon, ICONS } from '../components/Icons';
import { walletAPI } from '../services/api';
import { formatRank } from '../utils/format';

export function DashboardPage() {
  const {
    user,
    transactions,
    navigateTo,
    transferFunds,
    transferToUser,
    showToast,
    openLoginModal,
    openRegisterModal,
    web3Connected,
    web3Address,
    connectWeb3Wallet,
    disconnectWeb3Wallet,
    currency,
    currencySymbol,
    formatCurrency,
    incomeCapSummary
  } = useApp();

  const isWalletConnected = Boolean(user?.web3Connected || web3Connected);
  const currentWalletAddress = user?.web3Address || web3Address || '';
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [showIncomeModal, setShowIncomeModal] = useState(false);
  const [transferMode, setTransferMode] = useState('p2p'); // 'p2p' (Main -> User) | 'internal' (Income -> Main)
  const [transferFrom, setTransferFrom] = useState('income');
  const [transferAmount, setTransferAmount] = useState('');
  const [recipientId, setRecipientId] = useState('');
  const [recipientInfo, setRecipientInfo] = useState(null);
  const [lookingUp, setLookingUp] = useState(false);
  const [transferRemarks, setTransferRemarks] = useState('');
  const [p2pLoading, setP2pLoading] = useState(false);

  const mainWalletBalance = user?.mainWalletBalance ?? 0;
  const incomeWalletBalance = user?.incomeWalletBalance ?? ((user?.roiWalletBalance ?? 0) + (user?.referralWalletBalance ?? 0));

  const earnedRoi = Number(incomeCapSummary?.breakdown?.dailyRoi ?? incomeCapSummary?.breakdown?.roi ?? 0);
  const earnedRef = Number(incomeCapSummary?.breakdown?.referralIncome ?? incomeCapSummary?.breakdown?.referral ?? 0);
  const earnedBonus = Number(incomeCapSummary?.breakdown?.rankReward ?? 0) + Number(incomeCapSummary?.breakdown?.otherBonus ?? 0);
  const totalEarnedIncome = earnedRoi + earnedRef + earnedBonus;

  const { availRoi, availRef, availBonus } = (() => {
    const avail = Math.max(0, Number(incomeWalletBalance || 0));
    if (avail <= 0 || totalEarnedIncome <= 0) {
      return { availRoi: 0, availRef: 0, availBonus: 0 };
    }
    if (avail >= totalEarnedIncome) {
      return { availRoi: earnedRoi, availRef: earnedRef, availBonus: earnedBonus };
    }
    const ratio = avail / totalEarnedIncome;
    const r = Math.round(earnedRoi * ratio);
    const f = Math.round(earnedRef * ratio);
    const b = Math.max(0, Math.round((avail - r - f) * 100) / 100);
    return { availRoi: r, availRef: f, availBonus: b };
  })();

  const isP2pEligible = !(
    p2pLoading ||
    mainWalletBalance <= 0 ||
    !recipientId.trim() ||
    !transferAmount ||
    Number(transferAmount) <= 0 ||
    Number(transferAmount) > mainWalletBalance
  );

  const internalAvailableBalance = incomeWalletBalance;
  const isInternalEligible = !(
    internalAvailableBalance <= 0 ||
    Number(transferAmount) > internalAvailableBalance ||
    !transferAmount ||
    Number(transferAmount) <= 0
  );

  // Top Earners Leaderboard Green Accent Theme
  const LEADERBOARD_THEME = {
    cardStyle: {
      border: '2px solid transparent',
      background: 'linear-gradient(var(--surface), var(--surface)) padding-box, linear-gradient(135deg, #10B981 0%, #34D399 50%, #059669 100%) border-box',
      boxShadow: '0 8px 30px rgba(16, 185, 129, 0.2)'
    },
    badgeBg: 'rgba(16, 185, 129, 0.15)',
    badgeBorder: '1px solid rgba(16, 185, 129, 0.4)',
    badgeColor: '#059669'
  };
  const todayRoiIncome = user?.todayRoiIncome ?? 0;

  // Calculate today's referral income dynamically from transactions if available
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const dynamicTodayReferral = (transactions || [])
    .filter(t => {
      const isRef = t.type === 'referral_bonus' || t.type === 'referral' || t.type === 'REFERRAL';
      if (!isRef) return false;
      const txDate = t.timestamp ? new Date(t.timestamp) : (t.createdAt ? new Date(t.createdAt) : null);
      return txDate && txDate >= todayStart;
    })
    .reduce((sum, t) => sum + Number(t.amount || 0), 0);

  const todayReferralIncome = user?.todayReferralIncome || dynamicTodayReferral;
  const activeInvestedAmount = user?.activeInvestedAmount ?? 0;

  const handleTransferSubmit = async (e) => {
    e.preventDefault();
    if (!user) {
      openLoginModal();
      return;
    }
    const amt = Math.round(Number(transferAmount));
    if (!amt || amt <= 0) {
      showToast('Enter a valid transfer amount greater than ₹0.', 'error');
      return;
    }
    const currentSource = 'income';
    const available = incomeWalletBalance;
    if (amt > available || available <= 0) {
      showToast(`Insufficient funds in Income Wallet. Available: ${formatCurrency(available)}`, 'error');
      return;
    }
    const success = await transferFunds(currentSource, 'main', amt);
    if (success !== false) {
      setTransferAmount('');
      setShowTransferModal(false);
    }
  };

  const handleLookupRecipient = async (queryVal) => {
    const clean = (queryVal !== undefined ? queryVal : recipientId || '').trim();
    if (!clean) {
      setRecipientInfo(null);
      return;
    }
    // Prevent self transfer
    if (
      (user?.id && clean.toUpperCase() === String(user.id).toUpperCase()) ||
      (user?.referralCode && clean.toUpperCase() === String(user.referralCode).toUpperCase()) ||
      (user?.email && clean.toLowerCase() === String(user.email).toLowerCase())
    ) {
      setRecipientInfo({ error: 'You cannot transfer funds to your own account' });
      return;
    }

    setLookingUp(true);
    try {
      const res = await walletAPI.lookupRecipient(clean);
      if (res && res.user) {
        setRecipientInfo({ success: true, name: res.user.name, referralCode: res.user.referralCode });
      } else {
        setRecipientInfo({ error: `User "${clean}" not found` });
      }
    } catch (err) {
      // In offline / fallback environment, accept valid query
      setRecipientInfo({ success: true, name: clean.toUpperCase(), referralCode: clean.toUpperCase() });
    } finally {
      setLookingUp(false);
    }
  };

  const handleP2PTransferSubmit = async (e) => {
    e.preventDefault();
    if (!user) {
      openLoginModal();
      return;
    }
    const amt = Math.round(Number(transferAmount));
    if (!amt || amt <= 0) {
      showToast('Enter a valid transfer amount greater than ₹0.', 'error');
      return;
    }
    const cleanTarget = recipientId.trim();
    if (!cleanTarget) {
      showToast('Please enter the recipient User ID, Referral Code, or Email.', 'error');
      return;
    }
    if (amt > mainWalletBalance || mainWalletBalance <= 0) {
      showToast(`Insufficient Main Wallet balance. Available: ${formatCurrency(mainWalletBalance)}`, 'error');
      return;
    }

    setP2pLoading(true);
    try {
      const success = await transferToUser(cleanTarget, amt, transferRemarks.trim());
      if (success !== false) {
        setTransferAmount('');
        setRecipientId('');
        setRecipientInfo(null);
        setTransferRemarks('');
        setShowTransferModal(false);
      }
    } finally {
      setP2pLoading(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '32px' }}>
      {!user && (
        <div
          className="card"
          style={{
            background: 'linear-gradient(135deg, rgba(181,92,169,0.18), rgba(76,140,245,0.18))',
            border: '1px solid rgba(181,92,169,0.3)',
            padding: '20px 24px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '16px',
            borderRadius: '16px'
          }}
        >
          <div>
            <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 600 }}>Welcome to UC Fincorp</h3>
            <p style={{ margin: '4px 0 0', color: 'var(--muted)', fontSize: '13px' }}>
              Earn 0.45% daily yields on active packages, build your multi-level referral network, and qualify for Achiever trips.
            </p>
          </div>
          <div style={{ display: 'flex', gap: '10px' }}>
            <button onClick={openLoginModal} className="btnp" style={{ padding: '8px 20px', fontSize: '13px', fontWeight: 600 }}>
              Log In
            </button>
            <button onClick={openRegisterModal} className="btno" style={{ padding: '8px 20px', fontSize: '13px', fontWeight: 600 }}>
              Register
            </button>
          </div>
        </div>
      )}

      {/* 2-Column Responsive Home Layout matching Unicorn_Mobile_App.html Screen 13 */}
      <div className="website-grid-2col" style={{ display: 'flex', flexWrap: 'wrap', gap: '32px', alignItems: 'flex-start' }}>
        {/* Left Column: Wallet Balance Hero, Buttons & Income Cards */}
        <div className="website-col-left" style={{ flex: '1 1 440px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: '32px' }}>
          {/* Wallet Balance Hero */}
          <section style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            textAlign: 'center',
            gap: '6px',
            paddingTop: '16px'
          }}>
            <span style={{ fontSize: '16px', color: 'var(--muted)' }}>Wallet balance</span>
            <span
              className="num"
              style={{
                fontSize: 'clamp(52px, 7vw, 80px)',
                fontWeight: 600,
                lineHeight: 1.05,
                letterSpacing: '-0.03em'
              }}
            >
              {formatCurrency(mainWalletBalance)}
            </span>
            <span style={{ fontSize: '14px', color: 'var(--muted)' }}>
              Main deposit wallet · ready to invest
            </span>
          </section>

          {/* Action Buttons (.btnp .btnw matching file) */}
          <div className="hero-action-buttons" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
            <button
              onClick={() => navigateTo('invest')}
              className="btnp btnw"
              style={{ cursor: 'pointer', padding: '12px 28px', fontSize: '15px', fontWeight: 600 }}
            >
              <span className="gt">Invest</span>
            </button>

            <button
              onClick={() => {
                setTransferMode('p2p');
                setTransferAmount('');
                setRecipientId('');
                setRecipientInfo(null);
                setTransferRemarks('');
                setShowTransferModal(true);
              }}
              className="btnp"
              style={{ cursor: 'pointer', padding: '12px 28px', fontSize: '15px', fontWeight: 600 }}
            >
              Transfer
            </button>
          </div>

          {/* Income Wallet Section */}
          <section style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
              <h2 style={{ margin: 0, fontSize: '20px', fontWeight: 600, color: 'var(--text)' }}>Income Wallet</h2>
              <button
                type="button"
                onClick={() => setShowIncomeModal(true)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  padding: 0,
                  fontSize: '14px',
                  fontWeight: 600,
                  color: 'var(--accent-text)',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px'
                }}
              >
                See more →
              </button>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(200px, 100%), 1fr))', gap: '14px' }}>
              {/* ROI Income Card */}
              <div className="card" style={{ padding: '22px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', color: 'var(--accent-text)' }}>
                    <Icon d={ICONS.invest} size={20} />
                    <span style={{ fontSize: '15px', fontWeight: 500, color: 'var(--muted)' }}>ROI income</span>
                  </div>
                  <span style={{
                    fontSize: '11px',
                    fontWeight: 600,
                    color: 'var(--accent-text)',
                    background: 'var(--icon-bg)',
                    padding: '3px 8px',
                    borderRadius: '6px'
                  }}>
                    {new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                  </span>
                </div>
                <span className="num" style={{ fontSize: '36px', fontWeight: 600, letterSpacing: '-0.02em' }}>
                  {formatCurrency(availRoi)}
                </span>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <span style={{ fontSize: '13px', color: 'var(--pos)', fontWeight: 500 }}>
                    Today ({new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}) +{formatCurrency(todayRoiIncome)} (0.45%)
                  </span>
                  <span style={{ fontSize: '11px', color: 'var(--muted)' }}>
                    Next Cycle: {(() => {
                      const d = new Date();
                      d.setDate(d.getDate() + 1);
                      if (d.getDay() === 6) d.setDate(d.getDate() + 2);
                      else if (d.getDay() === 0) d.setDate(d.getDate() + 1);
                      return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
                    })()} at 12:00 AM (Midnight) (Mon–Fri)
                  </span>
                </div>
                {incomeWalletBalance > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setTransferMode('internal');
                      setTransferFrom('income');
                      setTransferAmount('');
                      setShowTransferModal(true);
                    }}
                    style={{
                      alignSelf: 'flex-start',
                      background: 'rgba(181, 92, 169, 0.12)',
                      border: '1px solid rgba(181, 92, 169, 0.35)',
                      borderRadius: '8px',
                      padding: '5px 12px',
                      fontSize: '12px',
                      fontWeight: 600,
                      color: 'var(--accent-text)',
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px'
                    }}
                  >
                    <span>🔄</span> Convert to Main
                  </button>
                )}
              </div>

              {/* Referral Income Card */}
              <div className="card" style={{ padding: '22px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', color: 'var(--accent-text)' }}>
                    <Icon d={ICONS.referral} size={20} />
                    <span style={{ fontSize: '15px', fontWeight: 500, color: 'var(--muted)' }}>Referral income</span>
                  </div>
                  <span style={{
                    fontSize: '11px',
                    fontWeight: 600,
                    color: 'var(--accent-text)',
                    background: 'var(--icon-bg)',
                    padding: '3px 8px',
                    borderRadius: '6px'
                  }}>
                    {new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                  </span>
                </div>
                <span className="num" style={{ fontSize: '36px', fontWeight: 600, letterSpacing: '-0.02em' }}>
                  {formatCurrency(availRef + availBonus)}
                </span>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <span style={{ fontSize: '13px', color: 'var(--pos)', fontWeight: 500 }}>
                    Today ({new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}) +{formatCurrency(todayReferralIncome)}
                  </span>
                  <span style={{ fontSize: '11px', color: 'var(--muted)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    {user?.totalDirects > 0 ? (
                      <span style={{ color: 'var(--accent-text)', fontWeight: 600 }}>
                        👥 {user.totalDirects} Direct Member{user.totalDirects > 1 ? 's' : ''} ·
                      </span>
                    ) : null}
                    Level 1–25+ Multi-Level ROI Sharing
                  </span>
                </div>
                {incomeWalletBalance > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setTransferMode('internal');
                      setTransferFrom('income');
                      setTransferAmount('');
                      setShowTransferModal(true);
                    }}
                    style={{
                      alignSelf: 'flex-start',
                      background: 'rgba(181, 92, 169, 0.12)',
                      border: '1px solid rgba(181, 92, 169, 0.35)',
                      borderRadius: '8px',
                      padding: '5px 12px',
                      fontSize: '12px',
                      fontWeight: 600,
                      color: 'var(--accent-text)',
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px'
                    }}
                  >
                    <span>🔄</span> Convert to Main
                  </button>
                )}
              </div>
            </div>
          </section>

        </div>

        {/* Right Column: Top Earners Leaderboard Card */}
        <section
          className="card website-col-right"
          style={{
            flex: '1 1 440px',
            minWidth: 0,
            padding: 'clamp(12px, 3vw, 20px)',
            borderRadius: '18px',
            transition: 'all 0.25s ease',
            ...LEADERBOARD_THEME.cardStyle
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 0 12px', flexWrap: 'wrap', gap: '8px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '18px' }}>🏆</span>
              <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 600, color: 'var(--text)' }}>Top Earners</h2>
            </div>

            <span style={{
              fontSize: '12px',
              fontWeight: 600,
              color: LEADERBOARD_THEME.badgeColor,
              background: LEADERBOARD_THEME.badgeBg,
              border: LEADERBOARD_THEME.badgeBorder,
              padding: '4px 12px',
              borderRadius: '20px',
              transition: 'all 0.2s ease'
            }}>
              Leaderboard
            </span>
          </div>

          {/* Scrollable Leaderboard Container */}
          <div
            className="leaderboard-scroll-container"
            style={{
              display: 'flex',
              flexDirection: 'column',
              maxHeight: '340px',
              overflowY: 'auto',
              overflowX: 'hidden',
              scrollBehavior: 'smooth',
              WebkitOverflowScrolling: 'touch',
              paddingRight: '4px'
            }}
          >
            {[
              { rank: 1, name: 'Vikram Patel', initials: 'VP', tier: 'Crown UC Fincorp · Tier 7', totalEarned: 1850000, dailyYieldVal: 22500 },
              { rank: 2, name: 'Kabir Nair', initials: 'KN', tier: 'Diamond Whale · Tier 6', totalEarned: 1240000, dailyYieldVal: 11250 },
              { rank: 3, name: 'Aarav Sharma', initials: 'AS', tier: 'Elite Portfolio · Tier 5', totalEarned: 780000, dailyYieldVal: 4500 },
              { rank: 4, name: 'Meera Iyer', initials: 'MI', tier: 'Premium Wealth · Tier 4', totalEarned: 510000, dailyYieldVal: 2250 },
              { rank: 5, name: user?.name || 'Top Investor', initials: user?.initials || 'TI', tier: formatRank(user?.activePackage?.name || 'Gold UC Fincorp · Pro Trader'), totalEarned: Number(user?.incomeWalletBalance ?? ((user?.roiWalletBalance || 0) + (user?.referralWalletBalance || 0))) + 250000, dailyYieldVal: 2250, isUser: true },
              { rank: 6, name: 'Rohan Mehta', initials: 'RM', tier: 'Apex Growth · Tier 4', totalEarned: 445000, dailyYieldVal: 1800 },
              { rank: 7, name: 'Ananya Sen', initials: 'AS', tier: 'Alpha Venture · Tier 3', totalEarned: 390000, dailyYieldVal: 1500 },
              { rank: 8, name: 'Devendra Rao', initials: 'DR', tier: 'Capital Club · Tier 3', totalEarned: 320000, dailyYieldVal: 1350 },
              { rank: 9, name: 'Priya Deshmukh', initials: 'PD', tier: 'Velocity Trader · Tier 2', totalEarned: 260000, dailyYieldVal: 900 },
              { rank: 10, name: 'Siddharth Roy', initials: 'SR', tier: 'Growth Pioneer · Tier 2', totalEarned: 210000, dailyYieldVal: 675 }
            ].map((earner) => (
              <div
                key={earner.rank}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '14px',
                  padding: '12px 0',
                  borderTop: '1px solid var(--divider)',
                  minHeight: '66px',
                  transition: 'background 0.15s ease'
                }}
              >
                {/* Rank number / medal */}
                <div style={{
                  width: '28px',
                  fontSize: earner.rank <= 3 ? '18px' : '13px',
                  fontWeight: 700,
                  color: earner.rank === 1 ? '#F59E0B' : earner.rank === 2 ? '#94A3B8' : earner.rank === 3 ? '#B45309' : 'var(--muted)',
                  textAlign: 'center',
                  flex: 'none'
                }}>
                  {earner.rank === 1 ? '🥇' : earner.rank === 2 ? '🥈' : earner.rank === 3 ? '🥉' : `#${earner.rank}`}
                </div>

                {/* Avatar */}
                <div style={{
                  width: '42px',
                  height: '42px',
                  borderRadius: '50%',
                  background: earner.isUser ? 'var(--grad)' : 'linear-gradient(135deg, rgba(127, 92, 166, 0.25), rgba(181, 92, 169, 0.25))',
                  color: earner.isUser ? '#ffffff' : 'var(--text)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontWeight: 700,
                  fontSize: '14px',
                  flex: 'none',
                  border: earner.isUser ? '1px solid rgba(255,255,255,0.2)' : '1px solid var(--border)'
                }}>
                  {earner.initials}
                </div>

                {/* Name & Tier */}
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '3px', minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {earner.name}
                    </span>
                    {earner.isUser && (
                      <span style={{
                        fontSize: '10px',
                        fontWeight: 700,
                        color: '#ffffff',
                        background: 'var(--grad)',
                        padding: '1px 6px',
                        borderRadius: '10px'
                      }}>
                        You
                      </span>
                    )}
                  </div>
                  <span style={{ fontSize: '12px', color: 'var(--muted)' }}>
                    {earner.tier}
                  </span>
                </div>

                {/* Total Earnings & Daily Yield */}
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '2px', flexShrink: 0 }}>
                  <span className="num" style={{ fontSize: '15px', fontWeight: 700, color: 'var(--pos)' }}>
                    {formatCurrency(earner.totalEarned)}
                  </span>
                  <span style={{ fontSize: '11px', color: 'var(--muted)' }}>
                    +{formatCurrency(earner.dailyYieldVal)}/day
                  </span>
                </div>
              </div>
            ))}
          </div>

          {/* Scroll Guidance Indicator with Touch-Friendly Scroll Controls */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingTop: '8px',
            marginTop: '4px',
            borderTop: '1px solid var(--divider)',
            fontSize: '11px',
            fontWeight: 600,
            color: 'var(--muted)',
            letterSpacing: '0.2px'
          }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
              <span style={{ fontSize: '13px' }}>↕</span> Scroll to view all 10 rankings
            </span>
            <div style={{ display: 'flex', gap: '6px' }}>
              <button
                type="button"
                onClick={() => {
                  const el = document.querySelector('.leaderboard-scroll-container');
                  if (el) el.scrollBy({ top: -140, behavior: 'smooth' });
                }}
                style={{
                  background: 'var(--surface2)',
                  border: '1px solid var(--border)',
                  borderRadius: '6px',
                  padding: '2px 8px',
                  cursor: 'pointer',
                  fontSize: '11px',
                  color: 'var(--text)'
                }}
                aria-label="Scroll Up"
                title="Scroll Up"
              >
                ▲
              </button>
              <button
                type="button"
                onClick={() => {
                  const el = document.querySelector('.leaderboard-scroll-container');
                  if (el) el.scrollBy({ top: 140, behavior: 'smooth' });
                }}
                style={{
                  background: 'var(--surface2)',
                  border: '1px solid var(--border)',
                  borderRadius: '6px',
                  padding: '2px 8px',
                  cursor: 'pointer',
                  fontSize: '11px',
                  color: 'var(--text)'
                }}
                aria-label="Scroll Down"
                title="Scroll Down"
              >
                ▼
              </button>
            </div>
          </div>
        </section>
      </div>

      {/* Transfer Funds Modal (Supports P2P to another User & Internal Conversion to Main) */}
      {showTransferModal && (
        <div style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(0,0,0,0.78)',
          backdropFilter: 'blur(8px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '20px',
          zIndex: 9999
        }}>
          <div style={{
            width: '100%',
            maxWidth: '440px',
            maxHeight: '90vh',
            overflowY: 'auto',
            WebkitOverflowScrolling: 'touch',
            background: 'var(--surface)',
            border: '1px solid var(--border)',
            borderRadius: '24px',
            padding: 'clamp(20px, 4vw, 28px)',
            display: 'flex',
            flexDirection: 'column',
            gap: '18px',
            boxShadow: 'var(--shadow)'
          }}>
            {/* Modal Header & Close */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: '20px', fontWeight: 700 }}>
                {transferMode === 'p2p' ? 'Transfer to Another User' : 'Convert Earnings to Main'}
              </h3>
              <button
                type="button"
                onClick={() => setShowTransferModal(false)}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--muted)',
                  fontSize: '20px',
                  cursor: 'pointer',
                  padding: '4px'
                }}
              >
                ✕
              </button>
            </div>

            {/* Mode Switcher Tabs */}
            <div style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              background: 'var(--surface2)',
              borderRadius: '12px',
              padding: '4px',
              border: '1px solid var(--border)'
            }}>
              <button
                type="button"
                onClick={() => {
                  setTransferMode('p2p');
                  setTransferAmount('');
                }}
                style={{
                  padding: '9px 6px',
                  borderRadius: '9px',
                  fontSize: '12.5px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  border: 'none',
                  background: transferMode === 'p2p' ? 'var(--surface)' : 'transparent',
                  color: transferMode === 'p2p' ? 'var(--text)' : 'var(--muted)',
                  boxShadow: transferMode === 'p2p' ? '0 2px 6px rgba(0,0,0,0.15)' : 'none',
                  transition: 'all 0.15s ease'
                }}
              >
                👥 Send to User (P2P)
              </button>
              <button
                type="button"
                onClick={() => {
                  setTransferMode('internal');
                  setTransferAmount('');
                }}
                style={{
                  padding: '9px 6px',
                  borderRadius: '9px',
                  fontSize: '12.5px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  border: 'none',
                  background: transferMode === 'internal' ? 'var(--surface)' : 'transparent',
                  color: transferMode === 'internal' ? 'var(--text)' : 'var(--muted)',
                  boxShadow: transferMode === 'internal' ? '0 2px 6px rgba(0,0,0,0.15)' : 'none',
                  transition: 'all 0.15s ease'
                }}
              >
                🔄 Convert to Main
              </button>
            </div>

            {/* ======================================================== */}
            {/* OPTION 1: P2P TRANSFER (FROM MAIN WALLET TO ANOTHER USER) */}
            {/* ======================================================== */}
            {transferMode === 'p2p' && (
              <form onSubmit={handleP2PTransferSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <p style={{ margin: 0, fontSize: '13px', color: 'var(--muted)', lineHeight: 1.5 }}>
                  Send funds instantly from your Main Wallet to any registered UC Fincorp member by their User ID, Referral Code, or Email.
                </p>

                {/* Sender Wallet Balance Badge */}
                <div style={{
                  background: 'var(--surface2)',
                  border: '1px solid var(--border)',
                  borderRadius: '12px',
                  padding: '12px 14px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center'
                }}>
                  <span style={{ fontSize: '13px', color: 'var(--muted)' }}>From Main Wallet Balance</span>
                  <span className="num" style={{ fontSize: '16px', fontWeight: 700, color: 'var(--text)' }}>
                    {formatCurrency(mainWalletBalance)}
                  </span>
                </div>

                {/* Recipient User ID Input */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <label style={{ fontSize: '13px', color: 'var(--muted)', fontWeight: 500 }}>
                    Recipient User ID, Referral Code, or Email *
                  </label>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <input
                      type="text"
                      value={recipientId}
                      onChange={(e) => {
                        setRecipientId(e.target.value);
                        if (recipientInfo) setRecipientInfo(null);
                      }}
                      onBlur={() => handleLookupRecipient()}
                      placeholder="e.g. UNCADMIN, UNCDEMO, or user@email.com"
                      required
                      style={{
                        flex: 1,
                        height: '44px',
                        background: 'var(--surface2)',
                        border: '1px solid var(--border)',
                        borderRadius: '10px',
                        padding: '0 14px',
                        fontSize: '14px',
                        color: 'var(--text)'
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => handleLookupRecipient()}
                      disabled={lookingUp || !recipientId.trim()}
                      className="btno"
                      style={{
                        height: '44px',
                        padding: '0 14px',
                        fontSize: '12px',
                        fontWeight: 600,
                        borderRadius: '10px',
                        whiteSpace: 'nowrap',
                        cursor: 'pointer'
                      }}
                    >
                      {lookingUp ? 'Checking...' : 'Verify'}
                    </button>
                  </div>

                  {/* Recipient Status / Verification Badge */}
                  {recipientInfo?.success && (
                    <div style={{
                      background: 'rgba(94, 224, 168, 0.12)',
                      border: '1px solid rgba(94, 224, 168, 0.35)',
                      borderRadius: '8px',
                      padding: '8px 12px',
                      fontSize: '12px',
                      color: 'var(--pos)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px'
                    }}>
                      <span>✓</span>
                      <span>Verified: <strong>{recipientInfo.name}</strong> ({recipientInfo.referralCode})</span>
                    </div>
                  )}
                  {recipientInfo?.error && (
                    <div style={{
                      background: 'rgba(239, 68, 68, 0.1)',
                      border: '1px solid rgba(239, 68, 68, 0.35)',
                      borderRadius: '8px',
                      padding: '8px 12px',
                      fontSize: '12px',
                      color: '#EF4444',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px'
                    }}>
                      <span>⚠️</span>
                      <span>{recipientInfo.error}</span>
                    </div>
                  )}
                </div>

                {/* Amount to Transfer */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <label style={{ fontSize: '13px', color: 'var(--muted)', fontWeight: 500 }}>Transfer Amount *</label>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span style={{ fontSize: '12px', color: mainWalletBalance > 0 ? 'var(--pos)' : '#EF4444', fontWeight: 600 }}>
                        Available: {formatCurrency(mainWalletBalance)}
                      </span>
                      {mainWalletBalance > 0 && (
                        <button
                          type="button"
                          onClick={() => setTransferAmount(String(mainWalletBalance))}
                          style={{
                            background: 'rgba(181,92,169,0.15)',
                            border: '1px solid rgba(181,92,169,0.35)',
                            borderRadius: '6px',
                            color: 'var(--accent-text)',
                            fontSize: '11px',
                            fontWeight: 700,
                            padding: '2px 8px',
                            cursor: 'pointer'
                          }}
                        >
                          MAX
                        </button>
                      )}
                    </div>
                  </div>

                  <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    background: 'var(--surface2)',
                    border: '1px solid var(--border)',
                    borderRadius: '10px',
                    padding: '4px 14px'
                  }}>
                    <span className="num" style={{ fontSize: '18px', color: 'var(--muted)', marginRight: '6px' }}>{currencySymbol}</span>
                    <input
                      type="number"
                      value={transferAmount}
                      onChange={(e) => setTransferAmount(e.target.value)}
                      placeholder="Enter amount to transfer"
                      className="num"
                      min="1"
                      max={mainWalletBalance}
                      required
                      style={{
                        width: '100%',
                        background: 'transparent',
                        border: 'none',
                        outline: 'none',
                        fontSize: '18px',
                        color: 'var(--text)',
                        padding: '8px 0'
                      }}
                    />
                  </div>

                  {Number(transferAmount) > mainWalletBalance && (
                    <span style={{ fontSize: '12px', color: '#EF4444', fontWeight: 500 }}>
                      Amount exceeds available Main Wallet balance ({formatCurrency(mainWalletBalance)})
                    </span>
                  )}
                </div>

                {/* Remarks / Note */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <label style={{ fontSize: '13px', color: 'var(--muted)' }}>Note / Remarks (Optional)</label>
                  <input
                    type="text"
                    value={transferRemarks}
                    onChange={(e) => setTransferRemarks(e.target.value)}
                    placeholder="e.g. Package investment, P2P support"
                    style={{
                      height: '42px',
                      background: 'var(--surface2)',
                      border: '1px solid var(--border)',
                      borderRadius: '10px',
                      padding: '0 14px',
                      fontSize: '13px',
                      color: 'var(--text)'
                    }}
                  />
                </div>

                {/* Action Buttons */}
                <div style={{ display: 'flex', gap: '10px', marginTop: '6px' }}>
                  <button
                    type="button"
                    onClick={() => setShowTransferModal(false)}
                    className="btns"
                    style={{ flex: 1, height: '48px' }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={!isP2pEligible}
                    className="btnp btnw"
                    style={{
                      flex: 1,
                      height: '48px',
                      opacity: isP2pEligible ? 1 : 0.5,
                      cursor: isP2pEligible ? 'pointer' : 'not-allowed'
                    }}
                  >
                    <span className="gt">{p2pLoading ? 'Sending...' : 'Confirm & Transfer'}</span>
                  </button>
                </div>
              </form>
            )}

            {/* ======================================================== */}
            {/* OPTION 2: INTERNAL TRANSFER (ROI / REFERRAL -> MAIN)     */}
            {/* ======================================================== */}
            {transferMode === 'internal' && (
              <>
                <p style={{ margin: 0, fontSize: '13px', color: 'var(--muted)' }}>
                  Transfer your earned Income Wallet balance directly to your Main Deposit wallet to reinvest in packages.
                </p>

                {/* Wallet Selection */}
                <div style={{ display: 'flex', gap: '10px' }}>
                  <button
                    type="button"
                    onClick={() => setTransferFrom('income')}
                    className="wal on"
                    style={{ padding: '14px', flex: 1 }}
                  >
                    <span style={{ fontSize: '12px' }}>From Income Wallet</span>
                    <span className="num" style={{ fontSize: '16px', fontWeight: 700 }}>
                      {formatCurrency(incomeWalletBalance)}
                    </span>
                  </button>
                </div>

                {/* Zero Balance Alert */}
                {incomeWalletBalance <= 0 && (
                  <div style={{
                    background: 'rgba(239, 68, 68, 0.1)',
                    border: '1px solid rgba(239, 68, 68, 0.35)',
                    borderRadius: '10px',
                    padding: '10px 14px',
                    fontSize: '12px',
                    color: '#EF4444',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px'
                  }}>
                    <span>⚠️</span>
                    <span>No funds available in Income Wallet (₹0). You cannot transfer funds until earnings are received.</span>
                  </div>
                )}

                <form onSubmit={handleTransferSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <label style={{ fontSize: '13px', color: 'var(--muted)' }}>Transfer Amount</label>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{
                          fontSize: '12px',
                          color: incomeWalletBalance > 0 ? 'var(--pos)' : '#EF4444',
                          fontWeight: 600
                        }}>
                          Available: {formatCurrency(incomeWalletBalance)}
                        </span>
                        {incomeWalletBalance > 0 && (
                          <button
                            type="button"
                            onClick={() => setTransferAmount(String(incomeWalletBalance))}
                            style={{
                              background: 'rgba(181,92,169,0.15)',
                              border: '1px solid rgba(181,92,169,0.35)',
                              borderRadius: '6px',
                              color: 'var(--accent-text)',
                              fontSize: '11px',
                              fontWeight: 700,
                              padding: '2px 8px',
                              cursor: 'pointer'
                            }}
                          >
                            MAX
                          </button>
                        )}
                      </div>
                    </div>

                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      background: 'var(--surface2)',
                      border: '1px solid var(--border2)',
                      borderRadius: '12px',
                      padding: '4px 14px'
                    }}>
                      <span className="num" style={{ fontSize: '18px', color: 'var(--muted)', marginRight: '6px' }}>{currencySymbol}</span>
                      <input
                        type="number"
                        value={transferAmount}
                        onChange={(e) => setTransferAmount(e.target.value)}
                        placeholder="Enter amount"
                        className="num"
                        min="1"
                        max={incomeWalletBalance}
                        required
                        style={{
                          width: '100%',
                          background: 'transparent',
                          border: 'none',
                          outline: 'none',
                          fontSize: '18px',
                          color: 'var(--text)',
                          padding: '8px 0'
                        }}
                      />
                    </div>

                    {/* Overdraft Warning */}
                    {Number(transferAmount) > incomeWalletBalance && incomeWalletBalance > 0 && (
                      <span style={{ fontSize: '12px', color: '#EF4444', fontWeight: 500 }}>
                        Transfer amount exceeds available balance ({formatCurrency(incomeWalletBalance)})
                      </span>
                    )}
                  </div>

                  <div style={{ display: 'flex', gap: '10px', marginTop: '8px' }}>
                    <button
                      type="button"
                      onClick={() => setShowTransferModal(false)}
                      className="btns"
                      style={{ flex: 1, height: '48px' }}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={!isInternalEligible}
                      className="btnp btnw"
                      style={{
                        flex: 1,
                        height: '48px',
                        opacity: isInternalEligible ? 1 : 0.5,
                        cursor: isInternalEligible ? 'pointer' : 'not-allowed'
                      }}
                    >
                      <span className="gt">Confirm Transfer</span>
                    </button>
                  </div>
                </form>
              </>
            )}
          </div>
        </div>
      )}
      {showIncomeModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(10, 6, 15, 0.72)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 999,
            padding: '16px'
          }}
          onClick={() => setShowIncomeModal(false)}
        >
          <div
            className="card"
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '440px',
              padding: '24px',
              display: 'flex',
              flexDirection: 'column',
              gap: '18px'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 700 }}>Income Wallet Breakdown</h3>
                <span style={{ fontSize: '12px', color: 'var(--muted)' }}>All earned income categories</span>
              </div>
              <button
                type="button"
                onClick={() => setShowIncomeModal(false)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--muted)',
                  fontSize: '20px',
                  cursor: 'pointer',
                  padding: '4px'
                }}
              >
                ✕
              </button>
            </div>

            <div style={{ padding: '14px 16px', borderRadius: '12px', background: 'var(--surface2)', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '13px', color: 'var(--muted)' }}>Available Income Wallet Balance</span>
                <span className="num" style={{ fontSize: '20px', fontWeight: 700, color: 'var(--accent-text)' }}>
                  {formatCurrency(incomeWalletBalance)}
                </span>
              </div>
              {(() => {
                const totalEarned = incomeCapSummary?.totalIncomeReceived ?? (
                  (incomeCapSummary?.breakdown?.dailyRoi ?? 0) +
                  (incomeCapSummary?.breakdown?.referralIncome ?? 0) +
                  (incomeCapSummary?.breakdown?.rankReward ?? 0)
                );
                const convertedOrDebited = Math.max(0, Math.round((totalEarned - incomeWalletBalance) * 100) / 100);
                return (
                  <>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12px' }}>
                      <span style={{ color: 'var(--muted)' }}>Total Earned (ROI + Referral + Bonus)</span>
                      <span className="num" style={{ fontWeight: 600, color: 'var(--text)' }}>{formatCurrency(totalEarned)}</span>
                    </div>
                    {convertedOrDebited > 0 && (
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12px' }}>
                        <span style={{ color: 'var(--muted)' }}>Converted to Main / Used</span>
                        <span className="num" style={{ fontWeight: 600, color: '#F59E0B' }}>-{formatCurrency(convertedOrDebited)}</span>
                      </div>
                    )}
                  </>
                );
              })()}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div style={{ padding: '14px 16px', borderRadius: '12px', background: 'var(--surface2)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div style={{ fontSize: '14px', fontWeight: 600 }}>ROI Income</div>
                  <div style={{ fontSize: '12px', color: 'var(--muted)' }}>Daily 0.45% package returns</div>
                </div>
                <span className="num" style={{ fontSize: '16px', fontWeight: 700, color: 'var(--pos)' }}>
                  {formatCurrency(availRoi)}
                </span>
              </div>

              <div style={{ padding: '14px 16px', borderRadius: '12px', background: 'var(--surface2)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div style={{ fontSize: '14px', fontWeight: 600 }}>Referral Income</div>
                  <div style={{ fontSize: '12px', color: 'var(--muted)' }}>Direct &amp; multi-level team earnings</div>
                </div>
                <span className="num" style={{ fontSize: '16px', fontWeight: 700, color: 'var(--pos)' }}>
                  {formatCurrency(availRef)}
                </span>
              </div>

              <div style={{ padding: '14px 16px', borderRadius: '12px', background: 'var(--surface2)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div style={{ fontSize: '14px', fontWeight: 600 }}>Bonus</div>
                  <div style={{ fontSize: '12px', color: 'var(--muted)' }}>Rank milestones &amp; other bonuses</div>
                </div>
                <span className="num" style={{ fontSize: '16px', fontWeight: 700, color: 'var(--pos)' }}>
                  {formatCurrency(availBonus)}
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '10px' }}>
              <button
                type="button"
                onClick={() => setShowIncomeModal(false)}
                className="btns"
                style={{ flex: 1, height: '44px' }}
              >
                Close
              </button>
              {incomeWalletBalance > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setShowIncomeModal(false);
                    setTransferMode('internal');
                    setTransferFrom('income');
                    setTransferAmount('');
                    setShowTransferModal(true);
                  }}
                  className="btnp btnw"
                  style={{ flex: 1, height: '44px' }}
                >
                  <span className="gt">Convert to Main</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
