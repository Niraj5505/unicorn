import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { authAPI } from '../services/api';

export function AuthModal() {
  const {
    isAuthModalOpen,
    closeAuthModal,
    authMode,
    setAuthMode,
    resetPasswordToken,
    setResetPasswordToken,
    login,
    register,
    theme
  } = useApp();

  // Registration step states: 1 = Email OTP verification, 2 = Complete User Details (including Phone Number)
  const [regStep, setRegStep] = useState(1);
  const [otpSent, setOtpSent] = useState(false);
  const [otp, setOtp] = useState('');
  const [verificationToken, setVerificationToken] = useState('');

  // Form states
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [referralCode, setReferralCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Password Reset / Recovery states
  const [forgotEmail, setForgotEmail] = useState('');
  const [resetTokenInput, setResetTokenInput] = useState('');
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [resetConfirmPassword, setResetConfirmPassword] = useState('');
  const [forgotSent, setForgotSent] = useState(false);
  const [previewUrl, setPreviewUrl] = useState('');

  if (!isAuthModalOpen) return null;

  const switchMode = (mode) => {
    setAuthMode(mode);
    setErrorMsg('');
    setSuccessMsg('');
    if (mode === 'register') {
      setRegStep(1);
      setOtpSent(false);
      setOtp('');
      setVerificationToken('');
    } else if (mode === 'forgot') {
      setForgotSent(false);
      if (!forgotEmail) {
        if (loginIdentifier && loginIdentifier.includes('@')) {
          setForgotEmail(loginIdentifier.trim());
        } else if (email && email.includes('@')) {
          setForgotEmail(email.trim());
        }
      }
    }
  };

  const handleSendOtp = async (e) => {
    e?.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    if (!email || !email.includes('@')) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }
    setLoading(true);
    try {
      const res = await authAPI.sendEmailOtp(email.trim().toLowerCase());
      setOtpSent(true);
      setSuccessMsg(res.message || 'OTP verification code sent to your email!');
    } catch (err) {
      setErrorMsg(err.message || 'Failed to send verification code. Please check your email.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e?.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    if (!otp || otp.trim().length < 4) {
      setErrorMsg('Please enter the 6-digit OTP code sent to your email.');
      return;
    }
    setLoading(true);
    try {
      const res = await authAPI.verifyEmailOtp(email.trim().toLowerCase(), otp.trim());
      setVerificationToken(res.verificationToken || 'verified');
      setSuccessMsg('Email verified successfully! Opening details form...');
      setTimeout(() => {
        setRegStep(2);
        setSuccessMsg('');
      }, 500);
    } catch (err) {
      setErrorMsg(err.message || 'Invalid or expired OTP. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleCompleteSignup = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    if (!name.trim()) {
      setErrorMsg('Please provide your full name.');
      return;
    }
    const digitsOnly = phone.replace(/\D/g, '');
    if (!phone.trim() || digitsOnly.length < 8) {
      setErrorMsg('Please provide a valid mobile phone number (at least 8 digits).');
      return;
    }
    if (!password || password.length < 6) {
      setErrorMsg('Password must be at least 6 characters.');
      return;
    }
    if (confirmPassword && password !== confirmPassword) {
      setErrorMsg('Passwords do not match. Please verify.');
      return;
    }
    setLoading(true);
    try {
      await register(
        name.trim(),
        email.trim().toLowerCase(),
        password,
        referralCode.trim(),
        phone.trim(),
        verificationToken,
        'email'
      );
    } catch (err) {
      setErrorMsg(err.message || 'Registration failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    const idVal = loginIdentifier.trim() || email.trim();
    if (!idVal || !password) {
      setErrorMsg('Please enter your email or phone number and password.');
      return;
    }
    setLoading(true);
    try {
      const ok = await login(idVal, password);
      if (!ok) {
        setErrorMsg('Invalid email, phone number, or password.');
      }
    } catch (err) {
      setErrorMsg(err.message || 'Authentication failed. Please check your credentials.');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async (e) => {
    e?.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    const targetEmail = (forgotEmail || loginIdentifier || email || '').trim().toLowerCase();
    if (!targetEmail || !targetEmail.includes('@')) {
      setErrorMsg('Please enter a valid registered email address.');
      return;
    }
    setLoading(true);
    try {
      const res = await authAPI.forgotPassword(targetEmail);
      setForgotSent(true);
      setSuccessMsg(res.message || 'Password reset link sent! Please check your email inbox.');
      if (res.previewUrl) {
        setPreviewUrl(res.previewUrl);
      }
    } catch (err) {
      setErrorMsg(err.message || 'Failed to send password reset link. Please check your email and try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e) => {
    e?.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    const token = (resetPasswordToken || resetTokenInput || '').trim();
    if (!token) {
      setErrorMsg('Password reset token is missing. Please click the link in your email or enter your token.');
      return;
    }
    if (!resetNewPassword || resetNewPassword.length < 6) {
      setErrorMsg('Password must be at least 6 characters.');
      return;
    }
    if (resetNewPassword !== resetConfirmPassword) {
      setErrorMsg('Passwords do not match. Please verify.');
      return;
    }

    setLoading(true);
    try {
      const res = await authAPI.resetPassword({
        token,
        newPassword: resetNewPassword
      });
      setSuccessMsg(res.message || 'Password reset successfully! You can now sign in.');
      try {
        window.history.replaceState({}, document.title, window.location.pathname.replace('/reset-password', '') || '/');
      } catch (err) {}
      setResetPasswordToken('');
      setResetTokenInput('');
      setResetNewPassword('');
      setResetConfirmPassword('');
      setTimeout(() => {
        switchMode('login');
        setSuccessMsg('Password updated! Please log in with your new password.');
      }, 1500);
    } catch (err) {
      setErrorMsg(err.message || 'Invalid or expired password reset token.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      data-theme={theme}
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        background: theme === 'light' ? 'rgba(15, 23, 42, 0.45)' : 'rgba(0, 0, 0, 0.78)',
        backdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 9999,
        padding: '16px'
      }}
    >
      <div style={{
        background: 'var(--surface)',
        border: '1px solid var(--border)',
        borderRadius: '24px',
        width: '100%',
        maxWidth: '430px',
        maxHeight: '90vh',
        overflowY: 'auto',
        WebkitOverflowScrolling: 'touch',
        padding: 'clamp(20px, 4vw, 28px) clamp(16px, 4vw, 24px)',
        position: 'relative',
        boxShadow: theme === 'light' ? '0 24px 60px rgba(0,0,0,0.12)' : '0 24px 60px rgba(0,0,0,0.4)',
        display: 'flex',
        flexDirection: 'column',
        gap: '16px',
        color: 'var(--text)'
      }}>
        {/* Close Button */}
        <button
          onClick={closeAuthModal}
          style={{
            position: 'absolute',
            top: '18px',
            right: '18px',
            background: 'none',
            border: 'none',
            color: 'var(--muted)',
            fontSize: '22px',
            cursor: 'pointer',
            padding: '4px'
          }}
        >
          ✕
        </button>

        {/* Brand Header */}
        <div style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
          <img
            src={theme === 'dark' ? '/uc-fincorp-two-weight-on-dark.png' : '/uc-fincorp-two-weight-on-light.png'}
            alt="UC Fincorp"
            style={{
              height: '42px',
              width: 'auto',
              maxWidth: '220px',
              objectFit: 'contain',
              display: 'block',
              marginBottom: '4px'
            }}
          />
          <h2 style={{ margin: '4px 0 0', fontSize: '22px', fontWeight: 700 }}>
            {authMode === 'login'
              ? 'Sign In to UC Fincorp'
              : authMode === 'forgot'
              ? 'Reset Your Password'
              : authMode === 'reset'
              ? 'Set New Password'
              : regStep === 1
              ? 'Verify Email with OTP'
              : 'Complete Your Account'}
          </h2>
          <span style={{ fontSize: '13px', color: 'var(--muted)' }}>
            {authMode === 'login'
              ? 'Fintech Investment & Yield Platform'
              : authMode === 'forgot'
              ? 'Enter your email to receive a password reset link'
              : authMode === 'reset'
              ? 'Choose a new secure password for your account'
              : regStep === 1
              ? 'Step 1 of 2: Get verified via 6-digit email OTP'
              : 'Step 2 of 2: Enter your details & mobile phone number'}
          </span>
        </div>

        {/* Mode Tabs (Sign In / Register / Back to Sign In) */}
        {(authMode === 'login' || authMode === 'register') ? (
          <div style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            background: 'var(--input-bg)',
            borderRadius: '12px',
            padding: '4px'
          }}>
            <button
              type="button"
              onClick={() => switchMode('login')}
              style={{
                padding: '8px',
                borderRadius: '8px',
                fontSize: '13px',
                fontWeight: 600,
                cursor: 'pointer',
                border: 'none',
                background: authMode === 'login' ? 'var(--surface)' : 'transparent',
                color: authMode === 'login' ? 'var(--text)' : 'var(--muted)',
                boxShadow: authMode === 'login' ? '0 2px 6px rgba(0,0,0,0.1)' : 'none'
              }}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => switchMode('register')}
              style={{
                padding: '8px',
                borderRadius: '8px',
                fontSize: '13px',
                fontWeight: 600,
                cursor: 'pointer',
                border: 'none',
                background: authMode === 'register' ? 'var(--surface)' : 'transparent',
                color: authMode === 'register' ? 'var(--text)' : 'var(--muted)',
                boxShadow: authMode === 'register' ? '0 2px 6px rgba(0,0,0,0.1)' : 'none'
              }}
            >
              Register
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', justifyContent: 'center' }}>
            <button
              type="button"
              onClick={() => switchMode('login')}
              style={{
                background: 'var(--input-bg)',
                border: '1px solid var(--border)',
                borderRadius: '8px',
                padding: '6px 14px',
                fontSize: '13px',
                fontWeight: 600,
                color: 'var(--text)',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              ← Back to Sign In
            </button>
          </div>
        )}

        {/* Alerts */}
        {errorMsg && (
          <div style={{
            background: 'rgba(239, 68, 68, 0.12)',
            border: '1px solid rgba(239, 68, 68, 0.4)',
            color: '#ef4444',
            fontSize: '13px',
            padding: '10px 14px',
            borderRadius: '10px',
            textAlign: 'center'
          }}>
            {errorMsg}
          </div>
        )}

        {successMsg && (
          <div style={{
            background: 'rgba(76, 175, 80, 0.12)',
            border: '1px solid rgba(76, 175, 80, 0.4)',
            color: 'var(--pos)',
            fontSize: '13px',
            padding: '10px 14px',
            borderRadius: '10px',
            textAlign: 'center'
          }}>
            {successMsg}
          </div>
        )}

        {/* ======================================================== */}
        {/* CASE 1: LOGIN (EMAIL OR PHONE NUMBER)                    */}
        {/* ======================================================== */}
        {authMode === 'login' && (
          <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--muted)', marginBottom: '6px' }}>
                Email Address or Phone Number
              </label>
              <input
                type="text"
                placeholder="Enter email or phone number"
                value={loginIdentifier}
                onChange={(e) => setLoginIdentifier(e.target.value)}
                required
                style={{
                  width: '100%',
                  height: '44px',
                  background: 'var(--input-bg)',
                  border: '1px solid var(--border)',
                  borderRadius: '10px',
                  padding: '0 14px',
                  fontSize: '14px',
                  color: 'var(--text)'
                }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--muted)', marginBottom: '6px' }}>
                Password
              </label>
              <input
                type="password"
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                style={{
                  width: '100%',
                  height: '44px',
                  background: 'var(--input-bg)',
                  border: '1px solid var(--border)',
                  borderRadius: '10px',
                  padding: '0 14px',
                  fontSize: '14px',
                  color: 'var(--text)'
                }}
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '6px' }}>
                <button
                  type="button"
                  onClick={() => switchMode('forgot')}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#c46db2',
                    fontSize: '12px',
                    fontWeight: 600,
                    cursor: 'pointer',
                    padding: '2px 0',
                    textDecoration: 'none'
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.textDecoration = 'underline')}
                  onMouseLeave={(e) => (e.currentTarget.style.textDecoration = 'none')}
                >
                  Forgot Password?
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="btnp btnw"
              style={{ width: '100%', height: '46px', fontSize: '15px', fontWeight: 600, marginTop: '4px', cursor: 'pointer' }}
            >
              {loading ? 'Signing In...' : 'Sign In'}
            </button>
          </form>
        )}

        {/* ======================================================== */}
        {/* CASE 3: FORGOT PASSWORD (REQUEST RESET LINK VIA EMAIL)   */}
        {/* ======================================================== */}
        {authMode === 'forgot' && (
          <form onSubmit={handleForgotPassword} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div style={{
              background: 'rgba(181, 92, 169, 0.08)',
              border: '1px solid rgba(181, 92, 169, 0.25)',
              borderRadius: '10px',
              padding: '12px 14px',
              fontSize: '13px',
              color: 'var(--muted)',
              lineHeight: 1.5
            }}>
              🔑 Enter your registered account email. We will send you an exclusive link with a secure token to reset your password.
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--muted)', marginBottom: '6px' }}>
                Registered Email Address *
              </label>
              <input
                type="email"
                placeholder="Enter registered email (e.g. user@example.com)"
                value={forgotEmail}
                onChange={(e) => setForgotEmail(e.target.value)}
                required
                style={{
                  width: '100%',
                  height: '44px',
                  background: 'var(--input-bg)',
                  border: '1px solid var(--border)',
                  borderRadius: '10px',
                  padding: '0 14px',
                  fontSize: '14px',
                  color: 'var(--text)'
                }}
              />
            </div>

            {previewUrl && (
              <div style={{
                background: 'rgba(59, 130, 246, 0.12)',
                border: '1px solid rgba(59, 130, 246, 0.35)',
                borderRadius: '10px',
                padding: '12px',
                fontSize: '12px',
                color: 'var(--text)'
              }}>
                <div style={{ fontWeight: 600, color: '#60a5fa', marginBottom: '4px' }}>⚡ Development Reset Link:</div>
                <a
                  href={previewUrl}
                  onClick={(e) => {
                    e.preventDefault();
                    try {
                      const urlObj = new URL(previewUrl, window.location.origin);
                      const tok = urlObj.searchParams.get('token') || urlObj.searchParams.get('resetToken');
                      if (tok) {
                        setResetPasswordToken(tok);
                        setResetTokenInput(tok);
                        switchMode('reset');
                      }
                    } catch (err) {}
                  }}
                  style={{ color: '#93c5fd', wordBreak: 'break-all', textDecoration: 'underline', cursor: 'pointer' }}
                >
                  {previewUrl}
                </a>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="btnp btnw"
              style={{ width: '100%', height: '46px', fontSize: '15px', fontWeight: 600, marginTop: '4px', cursor: 'pointer' }}
            >
              {loading ? 'Sending Reset Link...' : forgotSent ? 'Resend Reset Link' : 'Send Reset Link'}
            </button>

            <div style={{ textAlign: 'center', marginTop: '4px' }}>
              <button
                type="button"
                onClick={() => switchMode('login')}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--muted)',
                  fontSize: '13px',
                  cursor: 'pointer',
                  padding: '4px 8px'
                }}
                onMouseEnter={(e) => (e.currentTarget.style.color = 'var(--text)')}
                onMouseLeave={(e) => (e.currentTarget.style.color = 'var(--muted)')}
              >
                ← Back to Sign In
              </button>
            </div>
          </form>
        )}

        {/* ======================================================== */}
        {/* CASE 4: RESET PASSWORD (SUBMIT NEW PASSWORD)            */}
        {/* ======================================================== */}
        {authMode === 'reset' && (
          <form onSubmit={handleResetPassword} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div style={{
              background: 'rgba(181, 92, 169, 0.08)',
              border: '1px solid rgba(181, 92, 169, 0.25)',
              borderRadius: '10px',
              padding: '12px 14px',
              fontSize: '13px',
              color: 'var(--muted)',
              lineHeight: 1.5
            }}>
              🔒 Please set a new secure password for your account (minimum 6 characters).
            </div>

            {!(resetPasswordToken || resetTokenInput) && (
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--muted)', marginBottom: '6px' }}>
                  Reset Token *
                </label>
                <input
                  type="text"
                  placeholder="Paste reset token from email"
                  value={resetTokenInput}
                  onChange={(e) => setResetTokenInput(e.target.value)}
                  required
                  style={{
                    width: '100%',
                    height: '44px',
                    background: 'var(--input-bg)',
                    border: '1px solid var(--border)',
                    borderRadius: '10px',
                    padding: '0 14px',
                    fontSize: '14px',
                    color: 'var(--text)'
                  }}
                />
              </div>
            )}

            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--muted)', marginBottom: '6px' }}>
                New Password *
              </label>
              <input
                type="password"
                placeholder="Enter new password (min 6 characters)"
                value={resetNewPassword}
                onChange={(e) => setResetNewPassword(e.target.value)}
                required
                style={{
                  width: '100%',
                  height: '44px',
                  background: 'var(--input-bg)',
                  border: '1px solid var(--border)',
                  borderRadius: '10px',
                  padding: '0 14px',
                  fontSize: '14px',
                  color: 'var(--text)'
                }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--muted)', marginBottom: '6px' }}>
                Confirm New Password *
              </label>
              <input
                type="password"
                placeholder="Re-enter new password"
                value={resetConfirmPassword}
                onChange={(e) => setResetConfirmPassword(e.target.value)}
                required
                style={{
                  width: '100%',
                  height: '44px',
                  background: 'var(--input-bg)',
                  border: '1px solid var(--border)',
                  borderRadius: '10px',
                  padding: '0 14px',
                  fontSize: '14px',
                  color: 'var(--text)'
                }}
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="btnp btnw"
              style={{ width: '100%', height: '46px', fontSize: '15px', fontWeight: 600, marginTop: '4px', cursor: 'pointer' }}
            >
              {loading ? 'Updating Password...' : 'Save New Password'}
            </button>

            <div style={{ textAlign: 'center', marginTop: '4px' }}>
              <button
                type="button"
                onClick={() => switchMode('login')}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--muted)',
                  fontSize: '13px',
                  cursor: 'pointer',
                  padding: '4px 8px'
                }}
                onMouseEnter={(e) => (e.currentTarget.style.color = 'var(--text)')}
                onMouseLeave={(e) => (e.currentTarget.style.color = 'var(--muted)')}
              >
                ← Back to Sign In
              </button>
            </div>
          </form>
        )}

        {/* ======================================================== */}
        {/* CASE 2: REGISTRATION STEP 1 - EMAIL OTP VERIFICATION     */}
        {/* ======================================================== */}
        {authMode === 'register' && regStep === 1 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--muted)', marginBottom: '6px' }}>
                Your Email Address *
              </label>
              <input
                type="email"
                placeholder="Enter email to receive 6-digit OTP"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={otpSent && loading}
                required
                style={{
                  width: '100%',
                  height: '44px',
                  background: 'var(--input-bg)',
                  border: '1px solid var(--border)',
                  borderRadius: '10px',
                  padding: '0 14px',
                  fontSize: '14px',
                  color: 'var(--text)'
                }}
              />
            </div>

            {!otpSent ? (
              <button
                type="button"
                onClick={handleSendOtp}
                disabled={loading || !email}
                className="btnp btnw"
                style={{ width: '100%', height: '46px', fontSize: '14px', fontWeight: 600, cursor: 'pointer' }}
              >
                {loading ? 'Sending OTP...' : 'Send OTP'}
              </button>
            ) : (
              <form onSubmit={handleVerifyOtp} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                    <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--muted)' }}>
                      6-Digit Verification Code (OTP)
                    </label>
                    <button
                      type="button"
                      onClick={() => setOtpSent(false)}
                      style={{ background: 'none', border: 'none', color: 'var(--accent-text)', fontSize: '11px', cursor: 'pointer', padding: 0 }}
                    >
                      Change email
                    </button>
                  </div>
                  <input
                    type="text"
                    maxLength={6}
                    placeholder="Enter 6-digit OTP"
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                    required
                    autoFocus
                    style={{
                      width: '100%',
                      height: '48px',
                      background: 'var(--input-bg)',
                      border: '1px solid var(--border2)',
                      borderRadius: '10px',
                      padding: '0 14px',
                      fontSize: '20px',
                      fontWeight: 700,
                      letterSpacing: '6px',
                      textAlign: 'center',
                      color: 'var(--text)'
                    }}
                  />
                </div>

                <div style={{
                  fontSize: '12px',
                  color: 'var(--muted)',
                  textAlign: 'center',
                  background: 'var(--surface2)',
                  padding: '10px 12px',
                  borderRadius: '10px',
                  border: '1px solid var(--border)',
                  lineHeight: 1.5
                }}>
                  📩 A 6-digit verification code has been sent to <strong style={{ color: 'var(--text)' }}>{email}</strong> from <strong style={{ color: 'var(--accent-text)' }}>dharmikthanki5050@gmail.com</strong>.<br />
                  Please check your Gmail inbox (and Spam folder) to enter the code.
                </div>

                <button
                  type="submit"
                  disabled={loading || otp.length < 4}
                  className="btnp btnw"
                  style={{ width: '100%', height: '46px', fontSize: '15px', fontWeight: 600, cursor: 'pointer' }}
                >
                  {loading ? 'Verifying OTP...' : 'Verify OTP & Continue'}
                </button>

                <div style={{ textAlign: 'center' }}>
                  <button
                    type="button"
                    onClick={handleSendOtp}
                    disabled={loading}
                    style={{ background: 'none', border: 'none', color: 'var(--muted)', fontSize: '12px', cursor: 'pointer' }}
                  >
                    Didn't receive code? Resend OTP
                  </button>
                </div>
              </form>
            )}
          </div>
        )}

        {/* ======================================================== */}
        {/* CASE 3: REGISTRATION STEP 2 - USER DETAILS & PHONE NUMBER */}
        {/* ======================================================== */}
        {authMode === 'register' && regStep === 2 && (
          <form onSubmit={handleCompleteSignup} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {/* Verified Email Banner */}
            <div style={{
              background: 'rgba(76, 175, 80, 0.1)',
              border: '1px solid rgba(76, 175, 80, 0.3)',
              borderRadius: '12px',
              padding: '10px 14px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between'
            }}>
              <div>
                <div style={{ fontSize: '10px', color: 'var(--muted)', textTransform: 'uppercase', fontWeight: 600 }}>Verified Email</div>
                <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text)' }}>{email}</div>
              </div>
              <span style={{
                background: 'var(--pos)',
                color: '#fff',
                fontSize: '11px',
                fontWeight: 700,
                padding: '3px 8px',
                borderRadius: '6px'
              }}>
                ✓ Verified
              </span>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--muted)', marginBottom: '5px' }}>
                Full Name *
              </label>
              <input
                type="text"
                placeholder="e.g. Vikram Patel"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                style={{
                  width: '100%',
                  height: '42px',
                  background: 'var(--input-bg)',
                  border: '1px solid var(--border)',
                  borderRadius: '10px',
                  padding: '0 14px',
                  fontSize: '14px',
                  color: 'var(--text)'
                }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--muted)', marginBottom: '5px' }}>
                Mobile Phone Number *
              </label>
              <input
                type="tel"
                placeholder="e.g. +91 98765 43210"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                required
                style={{
                  width: '100%',
                  height: '42px',
                  background: 'var(--input-bg)',
                  border: '1px solid var(--border)',
                  borderRadius: '10px',
                  padding: '0 14px',
                  fontSize: '14px',
                  color: 'var(--text)'
                }}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--muted)', marginBottom: '5px' }}>
                  Password *
                </label>
                <input
                  type="password"
                  placeholder="Min 6 chars"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  style={{
                    width: '100%',
                    height: '42px',
                    background: 'var(--input-bg)',
                    border: '1px solid var(--border)',
                    borderRadius: '10px',
                    padding: '0 14px',
                    fontSize: '14px',
                    color: 'var(--text)'
                  }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--muted)', marginBottom: '5px' }}>
                  Confirm *
                </label>
                <input
                  type="password"
                  placeholder="Re-enter password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                  style={{
                    width: '100%',
                    height: '42px',
                    background: 'var(--input-bg)',
                    border: '1px solid var(--border)',
                    borderRadius: '10px',
                    padding: '0 14px',
                    fontSize: '14px',
                    color: 'var(--text)'
                  }}
                />
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--muted)', marginBottom: '5px' }}>
                Sponsor Referral Code (Optional)
              </label>
              <input
                type="text"
                placeholder="e.g. UNC88294 or UNCADMIN"
                value={referralCode}
                onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
                style={{
                  width: '100%',
                  height: '42px',
                  background: 'var(--input-bg)',
                  border: '1px solid var(--border)',
                  borderRadius: '10px',
                  padding: '0 14px',
                  fontSize: '14px',
                  color: 'var(--text)',
                  textTransform: 'uppercase'
                }}
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="btnp btnw"
              style={{ width: '100%', height: '48px', fontSize: '15px', fontWeight: 600, marginTop: '6px', cursor: 'pointer' }}
            >
              {loading ? 'Creating Account...' : 'Complete Registration'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
