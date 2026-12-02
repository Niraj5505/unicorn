import React, { useState, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { walletAPI } from '../services/api';
import { isKycApproved, getKycMeta } from '../utils/kycStatus';

const UPI_REGEX = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z]{2,64}$/;
const MIN_WITHDRAWAL_INR = 500;
const MAX_WITHDRAWAL_INR = 5000000;

const CRYPTO_NETWORKS = {
  'BNB Smart Chain': {
    currency: 'USDT',
    symbol: 'USDT (BEP-20)',
    networkFeeInr: 50,
    feeUsdt: 0.50
  },
  'Ethereum': {
    currency: 'USDT',
    symbol: 'USDT (ERC-20)',
    networkFeeInr: 300,
    feeUsdt: 3.00
  },
  'Polygon': {
    currency: 'USDT',
    symbol: 'USDT (Polygon)',
    networkFeeInr: 20,
    feeUsdt: 0.20
  }
};

export function WithdrawPage() {
  const {
    user,
    submitDirectWithdraw,
    navigateTo,
    showToast,
    openLoginModal,
    formatCurrency,
    transactions
  } = useApp();

  const [method, setMethod] = useState('UPI'); // 'UPI' | 'CRYPTO'
  const [upiId, setUpiId] = useState(user?.bankDetails?.upiId || '');
  const [walletAddress, setWalletAddress] = useState(user?.bankDetails?.walletAddress || user?.walletAddress || '');
  const [amount, setAmount] = useState('');
  const [network, setNetwork] = useState('BNB Smart Chain');
  const [twoFactorCode, setTwoFactorCode] = useState('');
  const [sendingOtp, setSendingOtp] = useState(false);
  const [confirmStep, setConfirmStep] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showKycPopup, setShowKycPopup] = useState(false);

  const kycApproved = isKycApproved(user);
  const kycMeta = getKycMeta(user?.kycStatus, user?.kycVerified);

  const availableInr = Number(user?.mainWalletBalance || 0);
  const availableUsdt = availableInr / 100;
  const networkCfg = CRYPTO_NETWORKS[network] || CRYPTO_NETWORKS['BNB Smart Chain'];

  const withdrawalHistory = useMemo(() => {
    return (transactions || []).filter(t => (t.type || '').toLowerCase() === 'withdrawal' || (t.type || '').toLowerCase() === 'withdraw');
  }, [transactions]);

  if (!user) {
    return (
      <div style={{ maxWidth: '480px', margin: '40px auto', width: '100%', textAlign: 'center', padding: '36px 24px', background: 'var(--surface)', borderRadius: '24px', border: '1px solid var(--border)' }}>
        <div style={{ fontSize: '48px', marginBottom: '16px' }}>🔐</div>
        <h2 style={{ margin: '0 0 8px 0', fontSize: '22px', color: 'var(--text)' }}>Authentication Required</h2>
        <p style={{ color: 'var(--muted)', fontSize: '14px', lineHeight: 1.6, marginBottom: '24px' }}>
          Please log in to withdraw funds from your Main Wallet via UPI or Crypto Wallet.
        </p>
        <button
          onClick={openLoginModal}
          className="btnp btnw"
          style={{ width: '100%', height: '48px', fontSize: '15px', fontWeight: 600, borderRadius: '12px', cursor: 'pointer' }}
        >
          Log In / Register
        </button>
      </div>
    );
  }

  const isCrypto = method === 'CRYPTO';
  const numAmount = Number(amount) || 0;
  const inrAmount = isCrypto ? Math.round(numAmount * 100) : Math.round(numAmount);
  const feeInr = isCrypto ? networkCfg.networkFeeInr : 0;
  const finalInr = Math.max(0, inrAmount - feeInr);
  const finalUsdt = Math.max(0, numAmount - networkCfg.feeUsdt);

  const handleMethodChange = (nextMethod) => {
    setMethod(nextMethod);
    setAmount('');
    setConfirmStep(false);
  };

  const validateBeforeConfirm = () => {
    if (!amount || isNaN(numAmount) || numAmount <= 0) {
      showToast('Please enter a valid withdrawal amount.', 'error');
      return false;
    }
    if (inrAmount < MIN_WITHDRAWAL_INR) {
      showToast(
        isCrypto
          ? `Minimum crypto withdrawal is ${(MIN_WITHDRAWAL_INR / 100).toFixed(2)} USDT (₹${MIN_WITHDRAWAL_INR}).`
          : `Minimum UPI withdrawal is ₹${MIN_WITHDRAWAL_INR}.`,
        'error'
      );
      return false;
    }
    if (inrAmount > MAX_WITHDRAWAL_INR) {
      showToast(`Maximum withdrawal per request is ₹${MAX_WITHDRAWAL_INR.toLocaleString('en-IN')}.`, 'error');
      return false;
    }
    if (inrAmount > availableInr) {
      showToast(`Insufficient Main Wallet balance. Available: ${formatCurrency(availableInr)}.`, 'error');
      return false;
    }

    if (!isCrypto) {
      const cleanUpi = upiId.trim();
      if (!UPI_REGEX.test(cleanUpi)) {
        showToast('Please enter a valid UPI ID (e.g. name@bank).', 'error');
        return false;
      }
    } else {
      const cleanAddr = walletAddress.trim();
      if (!/^0x[a-fA-F0-9]{40}$/.test(cleanAddr)) {
        showToast('Please enter a valid receiving wallet address (0x...).', 'error');
        return false;
      }
      if (inrAmount <= feeInr) {
        showToast(`Withdrawal amount must exceed the ${network} network fee (${networkCfg.feeUsdt} USDT).`, 'error');
        return false;
      }
    }

    if (!twoFactorCode || twoFactorCode.trim().length < 4) {
      showToast('Please enter your 6-digit 2FA code.', 'error');
      return false;
    }
    if (!/^\d{6}$/.test(twoFactorCode.trim())) {
      showToast('Please enter a 6-digit numeric 2FA code (not your 16-character setup key), or click Send Email Code.', 'error');
      return false;
    }

    return true;
  };

  const handleReviewClick = (e) => {
    e.preventDefault();
    if (!kycApproved) {
      setShowKycPopup(true);
      return;
    }
    if (!validateBeforeConfirm()) return;
    setConfirmStep(true);
  };

  const handleConfirmSubmit = async () => {
    if (!kycApproved) {
      setShowKycPopup(true);
      return;
    }
    if (!validateBeforeConfirm()) return;
    setIsSubmitting(true);

    try {
      const ok = await submitDirectWithdraw({
        withdrawalMethod: method,
        amount: inrAmount,
        currency: isCrypto ? networkCfg.currency : 'INR',
        upiId: isCrypto ? '' : upiId.trim(),
        walletAddress: isCrypto ? walletAddress.trim() : '',
        network: isCrypto ? network : '',
        otp: twoFactorCode.trim()
      });

      if (ok) {
        setAmount('');
        setTwoFactorCode('');
        setConfirmStep(false);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const statusBadgeStyle = (status) => {
    const s = String(status || '').toLowerCase();
    if (s === 'completed' || s === 'approved' || s === 'paid') {
      return { background: 'var(--pos-bg)', color: 'var(--pos)' };
    }
    if (s === 'processing') {
      return { background: 'rgba(59, 130, 246, 0.15)', color: '#60A5FA' };
    }
    if (s === 'rejected' || s === 'failed') {
      return { background: 'rgba(244, 67, 54, 0.15)', color: '#f44336' };
    }
    return { background: 'rgba(255, 152, 0, 0.15)', color: '#ff9800' };
  };

  return (
    <div style={{ width: '100%', maxWidth: '580px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <form
        onSubmit={handleReviewClick}
        style={{
          background: 'var(--surface)',
          border: '1px solid var(--border)',
          borderRadius: '24px',
          padding: '28px',
          display: 'flex',
          flexDirection: 'column',
          gap: '20px',
          boxShadow: 'var(--shadow)'
        }}
      >
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
          <button
            type="button"
            onClick={() => navigateTo('home')}
            aria-label="Back to dashboard"
            className="header-back-btn"
          >
            <span style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '32px',
              height: '32px',
              borderRadius: '10px',
              background: 'linear-gradient(135deg, #B55CA9 0%, #8A70D6 50%, #4C8CF5 100%)',
              color: '#ffffff',
              boxShadow: '0 2px 8px rgba(181, 92, 169, 0.35)',
              flexShrink: 0
            }}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M15 18l-6-6 6-6" />
              </svg>
            </span>
          </button>
          <div>
            <h1 style={{ margin: 0, fontSize: '24px', fontWeight: 700, color: 'var(--text)' }}>
              Main Wallet Withdrawal
            </h1>
            <span style={{ fontSize: '12px', color: 'var(--muted)' }}>
              Withdraw INR via UPI or Crypto to your wallet address
            </span>
          </div>
        </div>

        {/* Main Wallet Balance Banner */}
        <div style={{
          padding: '16px 18px',
          borderRadius: '16px',
          background: 'var(--surface2)',
          border: '1px solid var(--border)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '12px',
          flexWrap: 'wrap'
        }}>
          <div>
            <span style={{ fontSize: '12px', color: 'var(--muted)', display: 'block' }}>Available Main Wallet Balance</span>
            <span className="num" style={{ fontSize: '24px', fontWeight: 700, color: 'var(--text)' }}>
              {formatCurrency(availableInr)}
            </span>
            <span className="num" style={{ fontSize: '12px', color: 'var(--accent-text)', display: 'block', marginTop: '2px' }}>
              ≈ {availableUsdt.toFixed(2)} USDT
            </span>
          </div>
          <div style={{ fontSize: '11.5px', color: 'var(--muted)', maxWidth: '220px', lineHeight: 1.4 }}>
            Income wallet funds (ROI / Referral) must be transferred to your Main Wallet first.
          </div>
        </div>

        {/* Option Selector: Option 1 UPI | Option 2 Crypto */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <span style={{ fontSize: '13px', color: 'var(--muted)', fontWeight: 500 }}>
            Withdrawal Method
          </span>
          <div style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            padding: '4px',
            background: 'var(--surface2)',
            border: '1px solid var(--border)',
            borderRadius: '14px',
            gap: '4px'
          }}>
            <button
              type="button"
              onClick={() => handleMethodChange('UPI')}
              style={{
                padding: '11px 14px',
                borderRadius: '10px',
                fontSize: '13.5px',
                fontWeight: 600,
                cursor: 'pointer',
                border: 'none',
                background: !isCrypto ? 'var(--grad)' : 'transparent',
                color: !isCrypto ? '#ffffff' : 'var(--muted)',
                transition: 'all 0.15s ease'
              }}
            >
              Option 1: UPI (INR)
            </button>
            <button
              type="button"
              onClick={() => handleMethodChange('CRYPTO')}
              style={{
                padding: '11px 14px',
                borderRadius: '10px',
                fontSize: '13.5px',
                fontWeight: 600,
                cursor: 'pointer',
                border: 'none',
                background: isCrypto ? 'var(--grad)' : 'transparent',
                color: isCrypto ? '#ffffff' : 'var(--muted)',
                transition: 'all 0.15s ease'
              }}
            >
              Option 2: Crypto (USDT)
            </button>
          </div>
        </div>

        {!isCrypto ? (
          /* OPTION 1: UPI WITHDRAWAL */
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12.5px', color: 'var(--muted)' }}>
              <span>Withdrawal Currency: <strong style={{ color: 'var(--text)' }}>INR (₹)</strong></span>
              <span>Min: ₹500 · Max: ₹50,00,000</span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <span style={{ fontSize: '13px', color: 'var(--muted)', fontWeight: 500 }}>UPI ID</span>
              <input
                type="text"
                value={upiId}
                onChange={(e) => { setUpiId(e.target.value); setConfirmStep(false); }}
                placeholder="name@bank"
                style={{
                  height: '48px',
                  borderRadius: '12px',
                  background: 'var(--surface2)',
                  border: '1px solid var(--border)',
                  color: 'var(--text)',
                  fontSize: '14px',
                  padding: '0 16px',
                  outline: 'none',
                  width: '100%',
                  boxSizing: 'border-box'
                }}
              />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '13px', color: 'var(--muted)', fontWeight: 500 }}>Amount (INR)</span>
                <span style={{ fontSize: '12px', color: 'var(--muted)' }}>
                  Available: <strong style={{ color: 'var(--accent-text)' }}>{formatCurrency(availableInr)}</strong>
                </span>
              </div>
              <div style={{ position: 'relative' }}>
                <input
                  type="number"
                  step="1"
                  value={amount}
                  onChange={(e) => { setAmount(e.target.value); setConfirmStep(false); }}
                  placeholder="₹0"
                  style={{
                    height: '48px',
                    borderRadius: '12px',
                    background: 'var(--surface2)',
                    border: '1px solid var(--border)',
                    color: 'var(--text)',
                    fontSize: '16px',
                    fontWeight: 600,
                    padding: '0 75px 0 16px',
                    outline: 'none',
                    width: '100%',
                    fontFamily: 'Space Grotesk, monospace',
                    boxSizing: 'border-box'
                  }}
                />
                <button
                  type="button"
                  onClick={() => { setAmount(String(Math.min(availableInr, MAX_WITHDRAWAL_INR))); setConfirmStep(false); }}
                  style={{
                    position: 'absolute',
                    right: '8px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    padding: '6px 12px',
                    borderRadius: '8px',
                    background: 'var(--grad)',
                    color: '#fff',
                    border: 'none',
                    fontSize: '11px',
                    fontWeight: 700,
                    cursor: 'pointer'
                  }}
                >
                  MAX
                </button>
              </div>
            </div>
          </>
        ) : (
          /* OPTION 2: CRYPTO WALLET WITHDRAWAL (MANUAL WALLET DETAILS) */
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12.5px', color: 'var(--muted)' }}>
              <span>Withdrawal Currency: <strong style={{ color: 'var(--text)' }}>{networkCfg.symbol}</strong></span>
              <span>Min: 5.00 USDT</span>
            </div>

            {/* Network Selector */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <span style={{ fontSize: '13px', color: 'var(--muted)', fontWeight: 500 }}>Select Network</span>
              <select
                value={network}
                onChange={(e) => { setNetwork(e.target.value); setConfirmStep(false); }}
                style={{
                  height: '48px',
                  borderRadius: '12px',
                  background: 'var(--surface2)',
                  border: '1px solid var(--border)',
                  color: 'var(--text)',
                  fontSize: '14px',
                  padding: '0 14px',
                  outline: 'none',
                  width: '100%',
                  cursor: 'pointer'
                }}
              >
                {Object.keys(CRYPTO_NETWORKS).map((net) => (
                  <option key={net} value={net}>
                    {net} — Fee: {CRYPTO_NETWORKS[net].feeUsdt} USDT
                  </option>
                ))}
              </select>
            </div>

            {/* Receiving Wallet Address Input */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <span style={{ fontSize: '13px', color: 'var(--muted)', fontWeight: 500 }}>
                Receiving Wallet Address ({network})
              </span>
              <input
                type="text"
                value={walletAddress}
                onChange={(e) => { setWalletAddress(e.target.value); setConfirmStep(false); }}
                placeholder="Enter your 0x... wallet address"
                style={{
                  height: '48px',
                  borderRadius: '12px',
                  background: 'var(--surface2)',
                  border: '1px solid var(--border)',
                  color: 'var(--text)',
                  fontSize: '14px',
                  padding: '0 16px',
                  outline: 'none',
                  width: '100%',
                  fontFamily: 'Space Grotesk, monospace',
                  boxSizing: 'border-box'
                }}
              />
              <span style={{ fontSize: '11.5px', color: 'var(--muted)' }}>
                Double-check your wallet address and selected network before submitting.
              </span>
            </div>

            {/* Crypto Amount Input */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '13px', color: 'var(--muted)', fontWeight: 500 }}>Withdrawal Amount ({networkCfg.currency})</span>
                <span style={{ fontSize: '12px', color: 'var(--muted)' }}>
                  Available: <strong style={{ color: 'var(--accent-text)' }}>{availableUsdt.toFixed(2)} USDT</strong>
                </span>
              </div>
              <div style={{ position: 'relative' }}>
                <input
                  type="number"
                  step="0.01"
                  value={amount}
                  onChange={(e) => { setAmount(e.target.value); setConfirmStep(false); }}
                  placeholder="0.00 USDT"
                  style={{
                    height: '48px',
                    borderRadius: '12px',
                    background: 'var(--surface2)',
                    border: '1px solid var(--border)',
                    color: 'var(--text)',
                    fontSize: '16px',
                    fontWeight: 600,
                    padding: '0 75px 0 16px',
                    outline: 'none',
                    width: '100%',
                    fontFamily: 'Space Grotesk, monospace',
                    boxSizing: 'border-box'
                  }}
                />
                <button
                  type="button"
                  onClick={() => { setAmount(availableUsdt.toFixed(2)); setConfirmStep(false); }}
                  style={{
                    position: 'absolute',
                    right: '8px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    padding: '6px 12px',
                    borderRadius: '8px',
                    background: 'var(--grad)',
                    color: '#fff',
                    border: 'none',
                    fontSize: '11px',
                    fontWeight: 700,
                    cursor: 'pointer'
                  }}
                >
                  MAX
                </button>
              </div>
            </div>

            {/* Fee & Final Amount Breakdown */}
            <div style={{
              padding: '14px 16px',
              borderRadius: '14px',
              background: 'var(--surface2)',
              border: '1px solid var(--border)',
              display: 'flex',
              flexDirection: 'column',
              gap: '6px',
              fontSize: '13px'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--muted)' }}>Selected Network</span>
                <strong style={{ color: 'var(--text)' }}>{network}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--muted)' }}>Network Fee</span>
                <strong className="num" style={{ color: 'var(--text)' }}>{networkCfg.feeUsdt.toFixed(2)} {networkCfg.currency} (₹{networkCfg.networkFeeInr})</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--divider)', paddingTop: '6px', marginTop: '2px' }}>
                <span style={{ color: 'var(--muted)' }}>Final Withdrawal Amount</span>
                <strong className="num" style={{ color: 'var(--pos)' }}>
                  {numAmount > 0 ? `${finalUsdt.toFixed(2)} ${networkCfg.currency} (₹${finalInr.toLocaleString('en-IN')})` : `0.00 ${networkCfg.currency}`}
                </strong>
              </div>
            </div>
          </>
        )}

        {/* 2FA Code */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '13px', color: 'var(--muted)', fontWeight: 500 }}>
              2FA Code (6-digit)
            </span>
            <button
              type="button"
              onClick={async () => {
                setSendingOtp(true);
                try {
                  const r = await walletAPI.request2FA();
                  if (r?.previewOtp) {
                    setTwoFactorCode(String(r.previewOtp));
                    showToast(`Verification code generated: ${r.previewOtp}`);
                  } else {
                    showToast(r?.message || '6-digit verification code sent to your email!');
                  }
                } catch (err) {
                  showToast(err?.message || 'Failed to send 2FA code.', 'error');
                } finally {
                  setSendingOtp(false);
                }
              }}
              disabled={sendingOtp}
              className="chip"
              style={{ fontSize: '11.5px', padding: '4px 10px', cursor: 'pointer' }}
            >
              {sendingOtp ? 'Sending...' : 'Send Email Code'}
            </button>
          </div>
          <input
            type="text"
            inputMode="numeric"
            value={twoFactorCode}
            onChange={(e) => { setTwoFactorCode(e.target.value); setConfirmStep(false); }}
            placeholder="Enter 6-digit Authenticator / Email OTP"
            maxLength={6}
            style={{
              height: '48px',
              borderRadius: '12px',
              background: 'var(--surface2)',
              border: '1px solid var(--border)',
              color: 'var(--text)',
              fontSize: '14px',
              padding: '0 16px',
              outline: 'none',
              width: '100%',
              letterSpacing: '0.08em',
              boxSizing: 'border-box'
            }}
          />
          <span style={{ fontSize: '11.5px', color: 'var(--muted)' }}>
            Enter the 6-digit code from your Authenticator app (not the 16-char setup key), or click <strong>Send Email Code</strong>.
          </span>
        </div>

        {/* Confirmation Box or Primary Submit Button */}
        {confirmStep ? (
          <div style={{
            padding: '16px',
            borderRadius: '16px',
            background: 'rgba(181, 92, 169, 0.1)',
            border: '1px solid rgba(181, 92, 169, 0.35)',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
            fontSize: '13px'
          }}>
            <strong style={{ color: 'var(--text)', fontSize: '14px' }}>
              Confirm {isCrypto ? 'Crypto Withdrawal' : 'UPI Withdrawal'}
            </strong>
            <div style={{ color: 'var(--muted)', lineHeight: 1.5 }}>
              {isCrypto ? (
                <>
                  Wallet Address: <span className="num" style={{ color: 'var(--text)', wordBreak: 'break-all' }}>{walletAddress.trim()}</span><br />
                  Network: <strong style={{ color: 'var(--text)' }}>{network}</strong><br />
                  Final Payout: <strong className="num" style={{ color: 'var(--pos)' }}>{finalUsdt.toFixed(2)} {networkCfg.currency}</strong> (deducts ₹{inrAmount.toLocaleString('en-IN')} from Main Wallet)
                </>
              ) : (
                <>
                  UPI ID: <strong style={{ color: 'var(--text)' }}>{upiId.trim()}</strong><br />
                  Withdrawal Amount: <strong className="num" style={{ color: 'var(--pos)' }}>{formatCurrency(inrAmount)}</strong> from Main Wallet
                </>
              )}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginTop: '4px' }}>
              <button
                type="button"
                onClick={() => setConfirmStep(false)}
                className="btnp"
                style={{ height: '44px', fontSize: '13.5px' }}
                disabled={isSubmitting}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmSubmit}
                className="btnp btnw"
                style={{ height: '44px', fontSize: '13.5px', fontWeight: 700 }}
                disabled={isSubmitting}
              >
                {isSubmitting ? 'Submitting...' : 'Confirm Withdrawal'}
              </button>
            </div>
          </div>
        ) : (
          <button
            type="submit"
            className="btnp btnw"
            style={{
              width: '100%',
              height: '48px',
              fontSize: '15px',
              fontWeight: 600,
              cursor: 'pointer',
              borderRadius: '12px'
            }}
          >
            {isCrypto ? 'Submit Crypto Withdrawal' : 'Submit Withdrawal'}
          </button>
        )}
      </form>

      {/* Withdrawal History */}
      <section className="card" style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <h2 style={{ margin: 0, fontSize: '17px', fontWeight: 600 }}>Withdrawal History</h2>
        {withdrawalHistory.length === 0 ? (
          <p style={{ margin: 0, fontSize: '13.5px', color: 'var(--muted)' }}>
            No withdrawal requests yet.
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {withdrawalHistory.slice(0, 10).map((w, idx) => (
              <div
                key={w.id || idx}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '12px',
                  padding: '12px 0',
                  borderTop: idx === 0 ? 'none' : '1px solid var(--divider)'
                }}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text)' }}>
                    {w.method || 'Withdrawal'} {w.network ? `· ${w.network}` : ''}
                  </div>
                  <div className="num" style={{ fontSize: '12px', color: 'var(--muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {w.transactionHash ? `Tx: ${w.transactionHash}` : w.txHash || w.date}
                  </div>
                  {w.rejectionReason && (
                    <div style={{ fontSize: '11.5px', color: '#f44336', marginTop: '2px' }}>
                      Reason: {w.rejectionReason}
                    </div>
                  )}
                </div>
                <div style={{ textAlign: 'right', flexShrink: 0 }}>
                  <div className="num" style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text)' }}>
                    {w.amountFormatted || `-₹${Math.abs(Number(w.amount || 0)).toLocaleString('en-IN')}`}
                  </div>
                  <span style={{
                    display: 'inline-block',
                    marginTop: '3px',
                    fontSize: '11px',
                    fontWeight: 700,
                    padding: '2px 8px',
                    borderRadius: '12px',
                    ...statusBadgeStyle(w.status)
                  }}>
                    {w.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {showKycPopup && (
        <div
          onClick={() => setShowKycPopup(false)}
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
        >
          <div
            className="card"
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '420px',
              padding: '24px',
              display: 'flex',
              flexDirection: 'column',
              gap: '16px',
              textAlign: 'center'
            }}
          >
            <div style={{
              width: '52px',
              height: '52px',
              borderRadius: '50%',
              background: kycMeta.bg,
              color: kycMeta.color,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '24px',
              margin: '0 auto'
            }}>
              🛡️
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 700, color: 'var(--text)' }}>
                KYC Verification Required
              </h3>
              <p style={{ margin: 0, fontSize: '14px', color: 'var(--muted)', lineHeight: 1.5 }}>
                Complete your KYC verification to unlock withdrawals.
              </p>
            </div>
            <div style={{
              padding: '10px 14px',
              borderRadius: '10px',
              background: 'var(--surface2)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontSize: '13px'
            }}>
              <span style={{ color: 'var(--muted)' }}>Current KYC Status</span>
              <span style={{ fontWeight: 700, color: kycMeta.color }}>{kycMeta.label}</span>
            </div>
            {user?.kycRejectionReason && (
              <div style={{
                padding: '10px 12px',
                borderRadius: '10px',
                background: 'rgba(239, 68, 68, 0.08)',
                border: '1px solid rgba(239, 68, 68, 0.25)',
                fontSize: '12px',
                color: '#EF4444',
                textAlign: 'left'
              }}>
                Note: {user.kycRejectionReason}
              </div>
            )}
            <div style={{ display: 'flex', gap: '10px', marginTop: '4px' }}>
              <button
                type="button"
                onClick={() => setShowKycPopup(false)}
                className="btns"
                style={{ flex: 1, height: '44px' }}
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowKycPopup(false);
                  try {
                    sessionStorage.setItem('unicorn_open_kyc_modal', '1');
                  } catch (e) {}
                  navigateTo('profile');
                }}
                className="btnp btnw"
                style={{ flex: 1, height: '44px', fontWeight: 600 }}
              >
                <span className="gt">Go to KYC Verification</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
