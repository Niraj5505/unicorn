import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { Icon, ICONS } from '../components/Icons';
import { investAPI, referralAPI } from '../services/api';

export function ReferralPage() {
  const { user, setUser, team, referralTiers, achieverBonuses, rankSummary, showToast, navigateTo, currency, currencySymbol, formatCurrency, transactions } = useApp();
  const [selectedLevel, setSelectedLevel] = useState(1);
  const [showQrModal, setShowQrModal] = useState(false);

  const referralCode = user?.referralCode || '';
  const referralUrl = typeof window !== 'undefined' && window.location?.host ? `${window.location.host}/?ref=${referralCode}` : `www.ucfincorp.com/?ref=${referralCode}`;

  // Direct business progress calculation for Andaman Achiever Trip
  const directBizAmount = Number(user?.directBusiness || 0);
  const andamanTarget = 1500000;
  const andamanPct = Math.min(100, Math.round((directBizAmount / andamanTarget) * 100));
  const andamanProgressLabel = currency === 'USD'
    ? `$${((directBizAmount / 100) / 1000).toFixed(1)}k / $15k`
    : `₹${(directBizAmount / 100000).toFixed(1)}L / ₹15L`;

  // Check if activated through activeInvestedAmount, isReferralActivated flag, activePackage, or completed investment transaction
  const hasInvestmentTx = (transactions || []).some(t => {
    const isInv = t.type === 'invest' || t.type === 'INVEST' || t.method === 'Package Activation' || (t.title && t.title.toLowerCase().includes('activated'));
    const isCompleted = (t.status || '').toLowerCase() === 'completed' || (t.status || '').toLowerCase() === 'confirmed' || (t.status || '').toLowerCase() === 'active';
    return isInv && isCompleted;
  });

  const isActivated = Boolean(
    user && (
      Number(user.activeInvestedAmount || 0) > 0 ||
      user.isReferralActivated ||
      Boolean(user.activePackage) ||
      hasInvestmentTx
    )
  );

  // Sync active investments if not currently marked activated
  useEffect(() => {
    if (!isActivated && user) {
      investAPI.getUserInvestments()
        .then(res => {
          if (res?.investments?.length > 0) {
            const activeInvs = res.investments.filter(i => {
              const st = (i.status || '').toLowerCase();
              return st === 'confirmed' || st === 'active';
            });
            if (activeInvs.length > 0) {
              const total = activeInvs.reduce((acc, i) => acc + (Number(i.amount) || 0), 0);
              setUser(prev => prev ? {
                ...prev,
                activeInvestedAmount: Math.max(Number(prev.activeInvestedAmount || 0), total),
                isReferralActivated: true,
                activePackage: activeInvs[0] || prev.activePackage
              } : prev);
            }
          }
        })
        .catch(() => {});
    }
  }, [isActivated, user]);

  const handleActivateReferralsClick = async () => {
    try {
      await referralAPI.activate().catch(() => null);
    } catch (e) {}
    setUser(prev => prev ? { ...prev, isReferralActivated: true } : prev);
    showToast('Referral account successfully activated!');
  };

  const formatMoney = (val) => {
    if (typeof val === 'number') return formatCurrency(val);
    if (!val) return '';
    if (typeof val === 'string' && val.includes('₹')) {
      const num = Number(val.replace(/[₹,]/g, '').split('/')[0]);
      if (!isNaN(num)) {
        const converted = formatCurrency(num);
        return val.includes('/day') ? `${converted}/day` : converted;
      }
    }
    return val;
  };

  const handleCopyLink = () => {
    navigator.clipboard?.writeText(referralUrl);
    showToast('Referral link copied to clipboard!');
  };

  const handleShare = (platform) => {
    const text = `Join UC Fincorp with my referral code ${referralCode}: https://${referralUrl}`;
    if (platform === 'whatsapp') {
      window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`, '_blank');
    } else if (platform === 'telegram') {
      window.open(`https://t.me/share/url?url=${encodeURIComponent(`https://${referralUrl}`)}&text=${encodeURIComponent(text)}`, '_blank');
    } else if (platform === 'x') {
      window.open(`https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`, '_blank');
    } else if (platform === 'qr') {
      setShowQrModal(true);
    } else {
      if (navigator.share) {
        navigator.share({ title: 'UC Fincorp', text, url: `https://${referralUrl}` });
      } else {
        handleCopyLink();
      }
    }
  };

  const levelList = [1, 2, 3, 4, 5, 6, 11, 26];

  const getMembersForSelection = (lvl) => {
    const n = Number(lvl);
    if (n === 6) {
      return [6, 7, 8, 9, 10].flatMap(k => team[k] || []);
    }
    if (n === 11) {
      return Array.from({ length: 15 }, (_, i) => 11 + i).flatMap(k => team[k] || []);
    }
    if (n === 26) {
      return Object.keys(team || {})
        .map(Number)
        .filter(k => !isNaN(k) && k >= 26)
        .flatMap(k => team[k] || []);
    }
    return team[n] || [];
  };

  const members = getMembersForSelection(selectedLevel);
  const directReferralsCount = (team[1] || []).length || Number(user?.totalDirects || 0);
  const getTierForLevel = (lvl) => {
    const n = Number(lvl);
    if (n === 1) return { level: 1, rate: '5%', minDirects: 2, label: 'Level 1', chip: 'L1' };
    if (n >= 2 && n <= 5) return { level: n, rate: '2%', minDirects: 4, label: `Level ${n}`, chip: `L${n}` };
    if (n >= 6 && n <= 10) return { level: n, rate: '1%', minDirects: 7, label: 'Levels 6–10', chip: 'L6–10' };
    if (n >= 11 && n <= 25) return { level: n, rate: '0.25%', minDirects: 12, label: 'Levels 11–25', chip: 'L11–25' };
    return { level: n, rate: '0.125%', minDirects: 15, label: 'Level 26+', chip: 'L26+' };
  };
  const currentTier = getTierForLevel(selectedLevel);
  const isTierUnlocked = directReferralsCount >= currentTier.minDirects;

  const getInitials = (name) => {
    if (!name) return 'U';
    const parts = name.trim().split(' ');
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      <h1 className="num" style={{ margin: 0, fontSize: '32px', fontWeight: 600 }}>
        Referral
      </h1>

      <div className="website-grid-2col" style={{ display: 'flex', flexWrap: 'wrap', gap: '24px', alignItems: 'flex-start' }}>
        {/* Left Column */}
        <div className="website-col-left" style={{ flex: '1 1 440px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: '24px' }}>
          {/* Card 1: Your referral link */}
          <section className="card" style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <span style={{ fontSize: '14px', color: 'var(--muted)' }}>Your referral link</span>

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span
                className="num"
                style={{
                  flex: 1,
                  minWidth: 0,
                  fontSize: '14px',
                  fontWeight: 500,
                  padding: '12px 14px',
                  borderRadius: '12px',
                  background: 'var(--bg)',
                  border: '1px solid var(--border)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap'
                }}
              >
                {referralUrl}
              </span>
              <button
                onClick={handleCopyLink}
                className="btnp"
                style={{ height: '46px', padding: '0 20px', flexShrink: 0 }}
              >
                <Icon d={ICONS.copy} size={18} />
                Copy
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '10px' }}>
              <button
                onClick={() => handleShare('whatsapp')}
                className="share"
                style={{ width: '100%', height: '40px', padding: '0 8px', justifyContent: 'center', background: 'transparent', color: 'var(--btn-text)' }}
              >
                WhatsApp
              </button>
              <button
                onClick={() => handleShare('telegram')}
                className="share"
                style={{ width: '100%', height: '40px', padding: '0 8px', justifyContent: 'center', background: 'transparent', color: 'var(--btn-text)' }}
              >
                Telegram
              </button>
              <button
                onClick={() => handleShare('x')}
                className="share"
                style={{ width: '100%', height: '40px', padding: '0 8px', justifyContent: 'center', background: 'transparent', color: 'var(--btn-text)' }}
              >
                X
              </button>
              <button
                onClick={() => handleShare('more')}
                className="share"
                style={{ width: '100%', height: '40px', padding: '0 8px', justifyContent: 'center', background: 'transparent', color: 'var(--btn-text)' }}
              >
                More
              </button>
            </div>
          </section>

          {/* Card 2: Andaman Achiever Trip Progress (shown when activated) or Activate Referrals button (when not activated) */}
          {isActivated ? (
            <section className="card" style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <span style={{ fontSize: '16px', fontWeight: 600 }}>Andaman achiever trip</span>
                <span className="num" style={{ fontSize: '14px', color: 'var(--muted)' }}>
                  {andamanProgressLabel}
                </span>
              </div>
              <div
                role="progressbar"
                aria-valuemin="0"
                aria-valuemax="100"
                aria-valuenow={andamanPct}
                aria-label="Direct volume progress"
                style={{ height: '10px', borderRadius: '5px', background: 'var(--border)', overflow: 'hidden' }}
              >
                <div
                  style={{
                    width: `${Math.min(100, Math.max(12, andamanPct))}%`,
                    height: '100%',
                    background: 'var(--grad)',
                    borderRadius: '5px',
                    transition: 'width 0.4s ease'
                  }}
                />
              </div>
              <span style={{ fontSize: '13px', color: 'var(--muted)' }}>
                Direct volume needed to unlock the Andaman pass
              </span>
            </section>
          ) : (
            <button
              type="button"
              onClick={handleActivateReferralsClick}
              style={{
                width: '100%',
                height: '52px',
                borderRadius: '16px',
                background: 'linear-gradient(135deg, #B55CA9 0%, #8A70D6 50%, #4C8CF5 100%)',
                border: 'none',
                color: '#ffffff',
                fontSize: '16px',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '10px',
                boxShadow: '0 6px 20px rgba(181, 92, 169, 0.4)',
                transition: 'all 0.2s ease'
              }}
            >
              <Icon d={ICONS.invest} size={20} />
              <span>Activate Referrals</span>
            </button>
          )}

          {/* Card 3: Referral & Level Income Structure */}
          <section className="card" style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '15px', fontWeight: 600 }}>Referral &amp; Level Income</span>
              <span style={{ fontSize: '12px', color: 'var(--muted)' }}>
                Your Directs: <strong className="num" style={{ color: 'var(--text)' }}>{directReferralsCount}</strong>
              </span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', fontSize: '13px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 0.8fr 1.2fr', padding: '8px 0', color: 'var(--muted)', fontSize: '12px', borderBottom: '1px solid var(--divider)' }}>
                <span>Referral level</span>
                <span>Rate</span>
                <span style={{ textAlign: 'right' }}>Min directs</span>
              </div>
              {[
                { label: 'Level 1', rate: '5%', minDirects: 2 },
                { label: 'Levels 2–5', rate: '2%', minDirects: 4 },
                { label: 'Levels 6–10', rate: '1%', minDirects: 7 },
                { label: 'Levels 11–25', rate: '0.25%', minDirects: 12 },
                { label: 'Level 26+', rate: '0.125%', minDirects: 15 }
              ].map((row) => {
                const unlocked = directReferralsCount >= row.minDirects;
                return (
                  <div
                    key={row.label}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1.2fr 0.8fr 1.2fr',
                      padding: '9px 0',
                      borderBottom: '1px solid var(--divider)',
                      alignItems: 'center'
                    }}
                  >
                    <span style={{ fontWeight: 500 }}>{row.label}</span>
                    <span className="num" style={{ fontWeight: 600, color: 'var(--accent-text)' }}>{row.rate}</span>
                    <span className="num" style={{ textAlign: 'right', color: unlocked ? 'var(--pos)' : 'var(--muted)', fontWeight: 500 }}>
                      {row.minDirects} {unlocked ? '✓' : '🔒'}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>

        </div>

        {/* Right Column: My Team */}
        <section className="card website-col-right" style={{ flex: '1 1 440px', minWidth: 0, padding: '24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 600 }}>My team</h2>

          {!isActivated ? (
            <div style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              textAlign: 'center',
              padding: '36px 16px',
              gap: '16px'
            }}>
              <div style={{
                width: '64px',
                height: '64px',
                borderRadius: '50%',
                background: 'rgba(181, 92, 169, 0.12)',
                color: 'var(--accent-text)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '28px'
              }}>
                🔒
              </div>
              <div>
                <h3 style={{ margin: '0 0 6px 0', fontSize: '18px' }}>Activate Your Referral Account</h3>
                <p style={{ margin: 0, fontSize: '13px', color: 'var(--muted)', lineHeight: 1.5 }}>
                  Invest in any package (starting from {formatCurrency(10000)}) to activate your downline team hierarchy, unlock multi-tier generation overrides (up to 5% daily ROI-on-ROI), and qualify for Achiever travel passes.
                </p>
              </div>
              <button
                onClick={handleActivateReferralsClick}
                className="btnp"
                style={{ height: '44px', padding: '0 24px', fontSize: '14px', fontWeight: 600 }}
              >
                Activate by Investing
              </button>
            </div>
          ) : (
            <>
              {/* Level Filter Chips */}
              <div role="group" aria-label="Team level" style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
                {levelList.map(lvl => {
                  const tierInfo = getTierForLevel(lvl);
                  const isWide = lvl >= 6;
                  return (
                    <button
                      key={lvl}
                      onClick={() => setSelectedLevel(lvl)}
                      className={`chip ${selectedLevel === lvl ? 'on' : ''}`}
                      aria-pressed={selectedLevel === lvl}
                      style={{
                        minWidth: isWide ? '62px' : '44px',
                        height: '44px',
                        borderRadius: '999px',
                        padding: isWide ? '0 12px' : 0,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0
                      }}
                    >
                      {tierInfo.chip}
                    </button>
                  );
                })}
              </div>

              {/* Level Commission Subheader */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', fontSize: '13px', color: 'var(--muted)' }}>
                <span>
                  {currentTier.label} · {members.length} {members.length === 1 ? 'member' : 'members'}
                </span>
                <span className="num" style={{ color: 'var(--text)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                  <span>{currentTier.rate} commission</span>
                  <span style={{
                    fontSize: '11px',
                    padding: '2px 8px',
                    borderRadius: '999px',
                    background: isTierUnlocked ? 'rgba(94, 224, 168, 0.12)' : 'rgba(245, 158, 11, 0.12)',
                    color: isTierUnlocked ? 'var(--pos)' : '#F59E0B'
                  }}>
                    {isTierUnlocked ? `Unlocked (${directReferralsCount}/${currentTier.minDirects} directs)` : `Min ${currentTier.minDirects} directs (${directReferralsCount}/${currentTier.minDirects})`}
                  </span>
                </span>
              </div>

              {/* Downline Member Cards */}
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                {members.length > 0 ? (
                  members.map((m, idx) => (
                    <div
                      key={m.id || idx}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '14px',
                        padding: '14px 0',
                        borderTop: '1px solid var(--divider)',
                        minHeight: '64px'
                      }}
                    >
                      <div
                        style={{
                          width: '40px',
                          height: '40px',
                          borderRadius: '50%',
                          background: 'var(--icon-bg)',
                          color: 'var(--accent-text)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontWeight: 600,
                          fontSize: '14px',
                          flex: 'none'
                        }}
                      >
                        {getInitials(m.name)}
                      </div>

                      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0 }}>
                        <span style={{ fontSize: '15px', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {m.name}
                        </span>
                        <span style={{ fontSize: '12px', color: 'var(--muted)' }}>
                          Joined {m.joined}
                        </span>
                      </div>

                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '2px', flexShrink: 0 }}>
                        <span className="num" style={{ fontSize: '14px', fontWeight: 600 }}>
                          {formatMoney(m.active)}
                        </span>
                        <span style={{ fontSize: '11px', color: 'var(--muted)' }}>
                          Active capital
                        </span>
                      </div>
                    </div>
                  ))
                ) : (
                  <div style={{ padding: '32px 16px', textAlign: 'center', color: 'var(--muted)', fontSize: '14px', borderTop: '1px solid var(--divider)' }}>
                    <p style={{ margin: 0 }}>No members at {currentTier.label} yet.</p>
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      </div>

      {/* Rank Reward & Complete Referral Network Business */}
      {(() => {
        const personalBiz = rankSummary?.personalBusiness ?? Number(user?.activeInvestedAmount || 0);
        const networkBiz = rankSummary?.networkBusiness ?? Number(user?.teamBusiness || 0);
        const totalBiz = rankSummary?.totalBusiness ?? (personalBiz + networkBiz);
        const milestoneCycle = rankSummary?.milestoneCycle ?? 1;
        const cycleAccumulated = rankSummary?.cycleAccumulated ?? 0;
        const activePlanName = rankSummary?.activePlan?.rankName || rankSummary?.nextRankName || 'Plan A · Bronze Leader';
        const currentRank = rankSummary?.lastAchievedMilestone || rankSummary?.currentRank || user?.rank || 'Starter UC Fincorp';
        const nextTarget = rankSummary?.nextRankTarget ?? 250000;
        const remainingBiz = rankSummary?.remainingBusiness ?? (nextTarget ? Math.max(0, nextTarget - cycleAccumulated) : 0);
        const totalEarned = rankSummary?.totalRankRewardsEarned ?? 0;
        const history = rankSummary?.history || [];

        return (
          <section className="card" style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '18px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
              <div>
                <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 600 }}>Rank Reward &amp; Network Business</h2>
                <span style={{ fontSize: '12px', color: 'var(--muted)' }}>
                  Combined Personal + Complete Multi-Level Referral Network Business
                </span>
              </div>
              <span
                style={{
                  fontSize: '12px',
                  fontWeight: 700,
                  padding: '5px 12px',
                  borderRadius: '999px',
                  background: 'rgba(181, 92, 169, 0.14)',
                  color: 'var(--accent-text)',
                  border: '1px solid rgba(181, 92, 169, 0.3)'
                }}
              >
                {currentRank}
              </span>
            </div>

            {/* Business & Rank KPI Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(190px, 100%), 1fr))', gap: '12px' }}>
              <div style={{ padding: '14px 16px', borderRadius: '14px', background: 'var(--surface2)', border: '1px solid var(--border)' }}>
                <div style={{ fontSize: '12px', color: 'var(--muted)' }}>Personal Investment Business</div>
                <div className="num" style={{ fontSize: '20px', fontWeight: 700, marginTop: '4px' }}>{formatCurrency(personalBiz)}</div>
              </div>
              <div style={{ padding: '14px 16px', borderRadius: '14px', background: 'var(--surface2)', border: '1px solid var(--border)' }}>
                <div style={{ fontSize: '12px', color: 'var(--muted)' }}>Total Referral Network Business</div>
                <div className="num" style={{ fontSize: '20px', fontWeight: 700, marginTop: '4px' }}>{formatCurrency(networkBiz)}</div>
              </div>
              <div style={{ padding: '14px 16px', borderRadius: '14px', background: 'var(--surface2)', border: '1px solid var(--border)' }}>
                <div style={{ fontSize: '12px', color: 'var(--muted)' }}>Total Business (Personal + Network)</div>
                <div className="num" style={{ fontSize: '20px', fontWeight: 700, color: 'var(--pos)', marginTop: '4px' }}>{formatCurrency(totalBiz)}</div>
              </div>
              <div style={{ padding: '14px 16px', borderRadius: '14px', background: 'var(--surface2)', border: '1px solid var(--border)' }}>
                <div style={{ fontSize: '12px', color: 'var(--muted)' }}>Total Rank Rewards Earned</div>
                <div className="num" style={{ fontSize: '20px', fontWeight: 700, color: 'var(--pos)', marginTop: '4px' }}>{formatCurrency(totalEarned)}</div>
              </div>
            </div>

            {/* Active Independent Milestone Cycle Progress */}
            <div style={{ padding: '14px 16px', borderRadius: '14px', background: 'var(--surface2)', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', fontSize: '12px' }}>
                <span style={{ fontWeight: 700, color: 'var(--accent-text)' }}>
                  Active Cycle #{milestoneCycle}: {activePlanName}
                </span>
                <span style={{ color: 'var(--muted)' }}>
                  Fresh Cycle Progress: <strong className="num" style={{ color: 'var(--text)' }}>{formatCurrency(cycleAccumulated)}</strong>
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', fontSize: '13px' }}>
                <span style={{ color: 'var(--muted)' }}>
                  Next Milestone Target: <strong className="num" style={{ color: 'var(--text)' }}>{nextTarget ? `${formatCurrency(nextTarget)}${rankSummary?.activePlan?.bonusLabel ? ` (Bonus: ${rankSummary.activePlan.bonusLabel})` : ''}` : 'Max Rank Achieved'}</strong>
                </span>
                <span style={{ color: 'var(--muted)' }}>
                  Remaining Required: <strong className="num" style={{ color: 'var(--accent-text)' }}>{formatCurrency(remainingBiz)}</strong>
                </span>
              </div>
              {nextTarget ? (
                <div style={{ height: '8px', borderRadius: '999px', background: 'var(--border)', overflow: 'hidden' }}>
                  <div
                    style={{
                      height: '100%',
                      width: `${Math.min(100, Math.round((cycleAccumulated / nextTarget) * 100))}%`,
                      background: 'var(--grad)',
                      borderRadius: '999px',
                      transition: 'width 0.3s ease'
                    }}
                  />
                </div>
              ) : null}
            </div>

            {/* Rank Achievement History */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--muted)' }}>Rank Achievement History</div>
              {history.length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {history.map((item, idx) => (
                    <div
                      key={item._id || idx}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '10px 14px',
                        borderRadius: '12px',
                        background: 'var(--surface2)',
                        border: '1px solid var(--border)'
                      }}
                    >
                      <div>
                        <div style={{ fontSize: '14px', fontWeight: 600 }}>{item.rankName || item.rewardName}</div>
                        <div style={{ fontSize: '12px', color: 'var(--muted)' }}>
                          Target: {formatCurrency(item.targetVolume || item.targetINR || 0)} · {new Date(item.achievedAt || item.createdAt || Date.now()).toLocaleDateString('en-IN')}
                        </div>
                      </div>
                      <span className="num" style={{ fontSize: '14px', fontWeight: 700, color: 'var(--pos)' }}>
                        {item.bonusPercentage ? `${item.bonusPercentage}% (To Confirm)` : `+${formatCurrency(item.bonusAmount || item.bonusINR || 0)}`}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ fontSize: '13px', color: 'var(--muted)', padding: '12px 14px', borderRadius: '12px', background: 'var(--surface2)' }}>
                  No rank achievements yet. Reach {formatCurrency(250000)} total business (personal + referral network) to unlock your first {formatCurrency(5000)} bonus.
                </div>
              )}
            </div>
          </section>
        );
      })()}

      {/* QR Code Modal */}
      {showQrModal && (
        <div
          onClick={() => setShowQrModal(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.7)',
            backdropFilter: 'blur(8px)',
            zIndex: 2000,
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
              maxWidth: '380px',
              padding: '28px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '16px',
              textAlign: 'center'
            }}
          >
            <h3 style={{ margin: 0, fontSize: '20px' }}>Your Referral QR</h3>
            <p style={{ margin: 0, fontSize: '13px', color: 'var(--muted)' }}>
              Scan to join under referral code: <strong>{user.referralCode}</strong>
            </p>

            <div style={{ padding: '16px', background: '#fff', borderRadius: '16px' }}>
              <img
                src={`https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(`https://${referralUrl}`)}`}
                alt="Referral QR Code"
                style={{ width: '180px', height: '180px', display: 'block' }}
              />
            </div>

            <button
              onClick={() => setShowQrModal(false)}
              className="btnp btnw"
              style={{ width: '100%', height: '44px', fontSize: '14px' }}
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
