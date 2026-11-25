import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { Icon, ICONS } from '../components/Icons';
import paymentQrImage from '../assets/payment-qr.jpg';
import inrUpiQrImage from '../assets/inr-upi-qr.jpg';

function DepositStepHeader({ title, backLabel, onBack }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
      <button
        type="button"
        onClick={onBack}
        aria-label={backLabel}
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
      <h1 className="num" style={{ margin: 0, fontSize: '24px', fontWeight: 600 }}>{title}</h1>
    </div>
  );
}

export function DepositPage() {
  const {
    submitInrDeposit,
    submitUsdtDeposit,
    showToast,
    navigateTo,
    depositAmount,
    setDepositAmount
  } = useApp();

  // Local deposit method — does NOT affect the global app currency setting
  const [depositMethod, setDepositMethod] = useState('INR'); // 'INR' | 'USD'

  const [step, setStep] = useState('amount'); // 'amount' | 'method' | 'inr' | 'usdt'
  // Use custom deposit amount passed from Invest or default to '10000' (Starter min), allowing full custom editing
  const [amountInput, setAmountInput] = useState(() => depositAmount ? String(depositAmount) : '10000');
  const [utrNumber, setUtrNumber] = useState('');
  const [txHash, setTxHash] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [copiedUpi, setCopiedUpi] = useState(false);
  const [copiedAddress, setCopiedAddress] = useState(false);
  const [copiedField, setCopiedField] = useState('');

  const upiId = 'yespay.oubs8949135934@yesbankltd';
  const payeeName = 'Parshwanath Traders';
  const bankDetails = {
    accountName: 'PARSHWANATH TRADERS',
    bankName: 'The Udaipur Urban Co-operative Bank Ltd.',
    accountNumber: '786041111001685',
    accountType: 'Current Account',
    ifscCode: 'UUCB0786004',
    branch: 'Fatehpura, Udaipur (Raj.)'
  };
  const bep20Address = '0xEcd758C90E76E39226383CD6e5D2fDA1e30A69E2';

  // Use local depositMethod for deposit-page display — keeps global currency untouched
  const currency = depositMethod;
  const numAmount = Number(amountInput) || 0;
  const displayAmount = currency === 'INR'
    ? `₹${numAmount.toLocaleString('en-IN')}`
    : `$${numAmount.toLocaleString('en-US')}`;

  const usdtEquivalent = currency === 'INR' ? Math.round(numAmount / 100) : numAmount;

  const handleCopyUpi = () => {
    navigator.clipboard?.writeText(upiId);
    setCopiedUpi(true);
    showToast('UPI ID copied to clipboard!');
    setTimeout(() => setCopiedUpi(false), 2000);
  };

  const handleCopyText = (text, fieldName) => {
    navigator.clipboard?.writeText(text);
    setCopiedField(fieldName);
    showToast(`${fieldName} copied to clipboard!`);
    setTimeout(() => setCopiedField(''), 2000);
  };

  const handleCopyAddress = () => {
    navigator.clipboard?.writeText(bep20Address);
    setCopiedAddress(true);
    showToast('BEP-20 address copied!');
    setTimeout(() => setCopiedAddress(false), 2000);
  };

  const handleInrSubmit = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (isSubmitting) return;

    const cleanUtr = (utrNumber || '').trim();
    if (!cleanUtr || cleanUtr.length < 6) {
      showToast('Please enter your 12-digit UPI / UTR reference number', 'error');
      return;
    }
    const cleanAmount = Number(amountInput);
    if (!cleanAmount || cleanAmount <= 0) {
      showToast('Please enter a valid deposit amount', 'error');
      return;
    }
    const finalInr = currency === 'INR' ? Math.round(cleanAmount) : Math.round(cleanAmount * 100);
    if (finalInr < 100) {
      showToast('Minimum INR deposit is ₹100', 'error');
      return;
    }
    setIsSubmitting(true);
    try {
      const ok = await submitInrDeposit(cleanUtr, finalInr);
      if (ok !== false) {
        setUtrNumber('');
        setStep('amount');
        if (navigateTo) navigateTo('transactions');
      }
    } catch (err) {
      showToast(err.message || 'Deposit submission failed', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUsdtSubmit = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (isSubmitting) return;

    const cleanHash = (txHash || '').trim();
    if (!cleanHash || cleanHash.length < 8) {
      showToast('Please enter your BEP-20 TxID Hash', 'error');
      return;
    }
    const cleanAmount = Number(amountInput);
    if (!cleanAmount || cleanAmount <= 0) {
      showToast('Please enter a valid deposit amount', 'error');
      return;
    }
    const finalInr = currency === 'USD' ? Math.round(cleanAmount * 100) : Math.round(cleanAmount);
    if (finalInr < 100) {
      showToast('Minimum USDT deposit is $1 (₹100)', 'error');
      return;
    }
    setIsSubmitting(true);
    try {
      const ok = await submitUsdtDeposit(cleanHash, finalInr);
      if (ok !== false) {
        setTxHash('');
        setStep('amount');
        if (navigateTo) navigateTo('transactions');
      }
    } catch (err) {
      showToast(err.message || 'Deposit submission failed', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div style={{ width: '100%', maxWidth: '520px', margin: '20px auto 0', display: 'flex', flexDirection: 'column', gap: '14px' }}>
      {/* Main Card */}
      <section className="card" style={{ padding: 'clamp(20px, 4vw, 32px)', display: 'flex', flexDirection: 'column', gap: '28px' }}>
        {/* STEP 1: Enter Amount */}
        {step === 'amount' && (
          <>
            <DepositStepHeader
              title="Deposit"
              backLabel="Back to dashboard"
              onBack={() => (navigateTo ? navigateTo('home') : window.history.back())}
            />

            {/* Deposit Method Selector — local to this page, never touches global currency */}
            <div role="group" aria-label="Deposit method" style={{ display: 'flex', gap: '4px', padding: '4px', background: 'var(--surface2)', border: '1px solid var(--border)', borderRadius: '14px' }}>
              <button
                onClick={() => setDepositMethod('INR')}
                className={`seg ${depositMethod === 'INR' ? 'on' : ''}`}
                style={{ flex: 1, padding: '10px 16px', borderRadius: '10px', fontSize: '14px', fontWeight: 600 }}
              >
                INR (₹)
              </button>
              <button
                onClick={() => setDepositMethod('USD')}
                className={`seg ${depositMethod === 'USD' ? 'on' : ''}`}
                style={{ flex: 1, padding: '10px 16px', borderRadius: '10px', fontSize: '14px', fontWeight: 600 }}
              >
                USDT (BEP-20)
              </button>
            </div>

            {/* Amount input matching file */}
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px', padding: '12px 0' }}>
              <label htmlFor="amt" style={{ fontSize: '14px', color: 'var(--muted)' }}>
                {currency === 'USD' ? 'Enter amount (USDT)' : 'Enter amount (INR)'}
              </label>
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'center', gap: '6px', maxWidth: '100%' }}>
                <span className="num" style={{ fontSize: 'clamp(38px, 8vw, 56px)', fontWeight: 600, color: 'var(--muted)' }}>
                  {currency === 'INR' ? '₹' : '$'}
                </span>
                <input
                  id="amt"
                  type="text"
                  inputMode="decimal"
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  placeholder="0"
                  style={{
                    width: 'clamp(140px, 45vw, 240px)',
                    background: 'transparent',
                    border: 0,
                    borderBottom: '2px solid var(--border2)',
                    color: 'var(--text)',
                    fontSize: 'clamp(38px, 8vw, 56px)',
                    fontWeight: 600,
                    fontFamily: "'Space Grotesk', system-ui, sans-serif",
                    padding: '0 0 6px',
                    borderRadius: 0,
                    outline: 'none',
                    textAlign: 'center'
                  }}
                />
              </div>

              {/* Quick Preset Amount Chips */}
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', justifyContent: 'center', marginTop: '4px' }}>
                {(currency === 'INR' ? [10000, 25000, 50000, 100000] : [10, 50, 100, 500, 1000]).map(val => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => {
                      setAmountInput(String(val));
                      if (setDepositAmount) setDepositAmount(String(val));
                    }}
                    className="chip"
                    style={{
                      padding: '6px 12px',
                      borderRadius: '10px',
                      fontSize: '12px',
                      fontWeight: 600,
                      cursor: 'pointer',
                      border: Number(amountInput) === val ? '1px solid var(--accent-text)' : '1px solid var(--border)',
                      background: Number(amountInput) === val ? 'var(--icon-bg)' : 'var(--surface2)',
                      color: Number(amountInput) === val ? 'var(--accent-text)' : 'var(--text)'
                    }}
                  >
                    {currency === 'INR' ? `₹${val.toLocaleString('en-IN')}` : `${val} USDT`}
                  </button>
                ))}
              </div>
            </div>

            <button
              onClick={() => {
                const entered = Number(amountInput);
                if (!amountInput || !entered || entered <= 0) {
                  showToast('Please enter a valid deposit amount', 'error');
                  return;
                }
                const equivalentInr = depositMethod === 'USD' ? Math.round(entered * 100) : Math.round(entered);
                if (equivalentInr < 100) {
                  showToast(depositMethod === 'USD' ? 'Minimum USDT deposit is $1 (₹100)' : 'Minimum INR deposit is ₹100', 'error');
                  return;
                }
                setStep(depositMethod === 'USD' ? 'usdt' : 'inr');
              }}
              className="btnp btnw"
              style={{ width: '100%', height: '52px', fontSize: '16px', fontWeight: 600, cursor: 'pointer' }}
            >
              <span className="gt">Continue</span>
            </button>
          </>
        )}

        {/* STEP 2: Choose Method (.opt buttons matching file) */}
        {step === 'method' && (
          <>
            <DepositStepHeader
              title="Deposit"
              backLabel="Back to enter amount"
              onBack={() => setStep('amount')}
            />

            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '6px', textAlign: 'center' }}>
              <span style={{ fontSize: '14px', color: 'var(--muted)' }}>You are depositing</span>
              <span className="num" style={{ fontSize: '44px', fontWeight: 600 }}>{displayAmount}</span>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {/* Option INR */}
              <button
                onClick={() => setStep('inr')}
                className="opt"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '14px',
                  padding: '16px',
                  borderRadius: '16px',
                  background: 'var(--surface2)',
                  border: '1px solid var(--border)',
                  cursor: 'pointer',
                  textAlign: 'left',
                  transition: 'background 0.15s ease'
                }}
              >
                <div
                  className="num"
                  style={{
                    width: '48px',
                    height: '48px',
                    borderRadius: '50%',
                    background: 'var(--icon-bg)',
                    color: 'var(--accent-text)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 700,
                    fontSize: '20px',
                    flex: 'none'
                  }}
                >
                  ₹
                </div>
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '2px' }}>
                  <span style={{ fontSize: '16px', fontWeight: 600 }}>Deposit with INR</span>
                  <span style={{ fontSize: '13px', color: 'var(--muted)' }}>UPI · confirmed with your UTR</span>
                </div>
                <Icon d={ICONS.chevronRight} size={20} style={{ color: 'var(--muted)' }} />
              </button>

              {/* Option USDT */}
              <button
                onClick={() => setStep('usdt')}
                className="opt"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '14px',
                  padding: '16px',
                  borderRadius: '16px',
                  background: 'var(--surface2)',
                  border: '1px solid var(--border)',
                  cursor: 'pointer',
                  textAlign: 'left',
                  transition: 'background 0.15s ease'
                }}
              >
                <div
                  className="num"
                  style={{
                    width: '48px',
                    height: '48px',
                    borderRadius: '50%',
                    background: 'var(--icon-bg)',
                    color: 'var(--accent-text)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 700,
                    fontSize: '20px',
                    flex: 'none'
                  }}
                >
                  $
                </div>
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '2px' }}>
                  <span style={{ fontSize: '16px', fontWeight: 600 }}>Deposit with USDT</span>
                  <span style={{ fontSize: '13px', color: 'var(--muted)' }}>BEP-20 · Manual Verification</span>
                </div>
                <Icon d={ICONS.chevronRight} size={20} style={{ color: 'var(--muted)' }} />
              </button>
            </div>
          </>
        )}

        {/* STEP 3A: Deposit with INR (UPI & Bank Transfer) */}
        {step === 'inr' && (
          <form onSubmit={handleInrSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            <DepositStepHeader
              title="Deposit with UPI / Bank Transfer"
              backLabel="Back to enter amount"
              onBack={() => setStep('amount')}
            />

            {/* UPI & Bank Badge Banner */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: '14px',
              padding: '16px',
              borderRadius: '16px',
              background: 'linear-gradient(var(--surface2),var(--surface2)) padding-box, var(--grad) border-box',
              border: '2px solid transparent'
            }}>
              <div
                className="num"
                style={{
                  width: '44px',
                  height: '44px',
                  borderRadius: '12px',
                  background: 'var(--icon-bg)',
                  color: 'var(--accent-text)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontWeight: 700,
                  fontSize: '13px',
                  flex: 'none'
                }}
              >
                INR
              </div>
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '2px' }}>
                <span style={{ fontSize: '16px', fontWeight: 600 }}>UPI &amp; Bank Transfer</span>
                <span style={{ fontSize: '13px', color: 'var(--muted)' }}>Pay via UPI QR / VPA or Direct Bank Transfer (IMPS/NEFT)</span>
              </div>
            </div>

            {/* QR Code & Payee Info Card */}
            <div style={{
              display: 'flex',
              gap: '20px',
              alignItems: 'center',
              justifyContent: 'center',
              flexWrap: 'wrap',
              padding: '16px',
              borderRadius: '16px',
              background: 'var(--surface2)',
              border: '1px solid var(--border)'
            }}>
              <div style={{
                width: '180px',
                height: '180px',
                borderRadius: '14px',
                background: '#FFFFFF',
                color: '#3A3F55',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flex: 'none',
                overflow: 'hidden',
                padding: '6px',
                boxShadow: '0 4px 12px rgba(0,0,0,0.1)'
              }}>
                <img
                  src={inrUpiQrImage}
                  alt="UPI QR Code - Parshwanath Traders"
                  style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                />
              </div>

              <div style={{ flex: '1 1 200px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                  <span style={{ fontSize: '12px', color: 'var(--muted)' }}>Amount to pay</span>
                  <span className="num" style={{ fontSize: '26px', fontWeight: 700, color: 'var(--text)' }}>
                    {currency === 'INR' ? displayAmount : `₹${(numAmount * 100).toLocaleString('en-IN')}`}
                  </span>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                  <span style={{ fontSize: '12px', color: 'var(--muted)' }}>Payee Name</span>
                  <span style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text)' }}>
                    {payeeName}
                  </span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', background: 'var(--surface)', padding: '8px 12px', borderRadius: '10px', border: '1px solid var(--border)' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0 }}>
                    <span style={{ fontSize: '11px', color: 'var(--muted)' }}>UPI ID / VPA</span>
                    <span className="num" style={{ fontSize: '13px', fontWeight: 600, wordBreak: 'break-all' }}>{upiId}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyText(upiId, 'UPI ID')}
                    className="copy"
                    style={{ fontSize: '12px', padding: '6px 12px', flexShrink: 0 }}
                  >
                    <Icon d={copiedField === 'UPI ID' ? ICONS.check : ICONS.copy} size={14} />
                    <span>{copiedField === 'UPI ID' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Bank Transfer (IMPS / NEFT / RTGS) Details Card */}
            <div style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '12px',
              padding: '16px',
              borderRadius: '16px',
              background: 'var(--surface2)',
              border: '1px solid var(--border)'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: '13px', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--muted)' }}>
                  Bank Account Transfer (IMPS / NEFT)
                </span>
                <span style={{ fontSize: '11px', padding: '2px 8px', borderRadius: '6px', background: 'rgba(94, 224, 168, 0.15)', color: 'var(--pos)', fontWeight: 600 }}>
                  Current Account
                </span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '10px' }}>
                {/* Account Name */}
                <div style={{ background: 'var(--surface)', padding: '10px 12px', borderRadius: '10px', border: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                    <span style={{ fontSize: '11px', color: 'var(--muted)' }}>Account Name</span>
                    <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text)' }}>{bankDetails.accountName}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyText(bankDetails.accountName, 'Account Name')}
                    className="copy"
                    style={{ fontSize: '11px', padding: '5px 8px' }}
                    title="Copy Account Name"
                  >
                    <Icon d={copiedField === 'Account Name' ? ICONS.check : ICONS.copy} size={13} />
                  </button>
                </div>

                {/* Account Number */}
                <div style={{ background: 'var(--surface)', padding: '10px 12px', borderRadius: '10px', border: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                    <span style={{ fontSize: '11px', color: 'var(--muted)' }}>Account Number</span>
                    <span className="num" style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text)' }}>{bankDetails.accountNumber}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyText(bankDetails.accountNumber, 'Account Number')}
                    className="copy"
                    style={{ fontSize: '11px', padding: '5px 8px' }}
                    title="Copy Account Number"
                  >
                    <Icon d={copiedField === 'Account Number' ? ICONS.check : ICONS.copy} size={13} />
                  </button>
                </div>

                {/* IFSC Code */}
                <div style={{ background: 'var(--surface)', padding: '10px 12px', borderRadius: '10px', border: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                    <span style={{ fontSize: '11px', color: 'var(--muted)' }}>IFSC Code</span>
                    <span className="num" style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text)' }}>{bankDetails.ifscCode}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyText(bankDetails.ifscCode, 'IFSC Code')}
                    className="copy"
                    style={{ fontSize: '11px', padding: '5px 8px' }}
                    title="Copy IFSC Code"
                  >
                    <Icon d={copiedField === 'IFSC Code' ? ICONS.check : ICONS.copy} size={13} />
                  </button>
                </div>

                {/* Bank Name & Branch */}
                <div style={{ background: 'var(--surface)', padding: '10px 12px', borderRadius: '10px', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '2px' }}>
                  <span style={{ fontSize: '11px', color: 'var(--muted)' }}>Bank &amp; Branch</span>
                  <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text)', lineHeight: 1.3 }}>
                    {bankDetails.bankName}
                  </span>
                  <span style={{ fontSize: '11px', color: 'var(--muted)' }}>{bankDetails.branch}</span>
                </div>
              </div>
            </div>

            {/* UTR Input */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <label htmlFor="utr" style={{ fontSize: '14px', fontWeight: 500, color: 'var(--muted)' }}>
                UTR / Reference Number
              </label>
              <input
                id="utr"
                type="text"
                value={utrNumber}
                onChange={(e) => setUtrNumber(e.target.value)}
                placeholder="Enter 12-digit UTR from your UPI or Net Banking app"
                required
                style={{
                  height: '52px',
                  borderRadius: '14px',
                  background: 'var(--surface2)',
                  border: '1px solid var(--border2)',
                  color: 'var(--text)',
                  fontSize: '16px',
                  padding: '0 16px',
                  outline: 'none'
                }}
              />
            </div>

            <button
              type="submit"
              onClick={handleInrSubmit}
              disabled={isSubmitting}
              className="btnp btnw"
              style={{
                width: '100%',
                height: '52px',
                fontSize: '16px',
                fontWeight: 600,
                cursor: isSubmitting ? 'not-allowed' : 'pointer',
                opacity: isSubmitting ? 0.75 : 1
              }}
            >
              <span className="gt">
                {isSubmitting ? 'Submitting Deposit...' : 'I have paid — submit UTR'}
              </span>
            </button>
          </form>
        )}

        {/* STEP 3B: Deposit with USDT BEP-20 (matching screen 5/14) */}
        {step === 'usdt' && (
          <form onSubmit={handleUsdtSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
            <DepositStepHeader
              title="Deposit with USDT"
              backLabel="Back to enter amount"
              onBack={() => setStep('amount')}
            />

            {/* USDT Badge Banner */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: '14px',
              padding: '16px',
              borderRadius: '16px',
              background: 'linear-gradient(var(--surface2),var(--surface2)) padding-box, var(--grad) border-box',
              border: '2px solid transparent'
            }}>
              <div
                className="num"
                style={{
                  width: '44px',
                  height: '44px',
                  borderRadius: '50%',
                  background: 'var(--icon-bg)',
                  color: 'var(--accent-text)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontWeight: 700,
                  fontSize: '20px',
                  flex: 'none'
                }}
              >
                $
              </div>
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '2px' }}>
                <span style={{ fontSize: '16px', fontWeight: 600 }}>USDT</span>
                <span style={{ fontSize: '13px', color: 'var(--muted)' }}>Network: BEP-20 (BNB Smart Chain)</span>
              </div>
            </div>

            {/* QR Code & Amount */}
            <div style={{ display: 'flex', gap: '20px', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap' }}>
              <div style={{
                width: '168px',
                height: '168px',
                borderRadius: '14px',
                background: '#FFFFFF',
                color: '#3A3F55',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flex: 'none',
                overflow: 'hidden',
                padding: '6px'
              }}>
                <img
                  src={paymentQrImage}
                  alt="BEP-20 Payment QR Code"
                  style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                />
              </div>

              <div style={{ flex: '1 1 180px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                  <span style={{ fontSize: '13px', color: 'var(--muted)' }}>Send exactly</span>
                  <span className="num" style={{ fontSize: '28px', fontWeight: 600 }}>
                    {usdtEquivalent} USDT
                  </span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                    <span style={{ fontSize: '12px', color: 'var(--muted)' }}>Deposit address (BEP-20)</span>
                    <span className="num" style={{ fontSize: '13px', fontWeight: 600 }}>
                      {bep20Address.slice(0, 8)}...{bep20Address.slice(-6)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyAddress}
                    className="copy"
                    style={{ fontSize: '13px', padding: '8px 14px' }}
                  >
                    <Icon d={copiedAddress ? ICONS.check : ICONS.copy} size={16} />
                    <span>{copiedAddress ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>
            </div>

            <p style={{ margin: 0, padding: '14px 16px', borderRadius: '14px', background: 'var(--surface3)', fontSize: '13px', lineHeight: 1.5, color: 'var(--text2)' }}>
              Send only USDT on the BEP-20 network. After transfer, submit your TxHash below. Funds will be credited once verified by administration.
            </p>

            {/* TxID Input */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <label htmlFor="txid" style={{ fontSize: '14px', fontWeight: 500, color: 'var(--muted)' }}>
                Transaction Hash (TxID)
              </label>
              <input
                id="txid"
                type="text"
                value={txHash}
                onChange={(e) => setTxHash(e.target.value)}
                placeholder="0x... paste your BSC transaction hash"
                required
                style={{
                  height: '52px',
                  borderRadius: '14px',
                  background: 'var(--surface2)',
                  border: '1px solid var(--border2)',
                  color: 'var(--text)',
                  fontSize: '15px',
                  padding: '0 16px',
                  outline: 'none'
                }}
              />
            </div>

            <button
              type="submit"
              onClick={handleUsdtSubmit}
              disabled={isSubmitting}
              className="btnp btnw"
              style={{
                width: '100%',
                height: '52px',
                fontSize: '16px',
                fontWeight: 600,
                cursor: isSubmitting ? 'not-allowed' : 'pointer',
                opacity: isSubmitting ? 0.75 : 1
              }}
            >
              <span className="gt">
                {isSubmitting ? 'Submitting Deposit...' : 'I have paid — submit TxHash'}
              </span>
            </button>
          </form>
        )}
      </section>
    </div>
  );
}
