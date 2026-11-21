import React from 'react';
import { useApp } from '../context/AppContext';
import { Navbar } from './Navbar';
import { BottomNav } from './BottomNav';
import { TwoFactorModal } from './TwoFactorModal';
import { AuthModal } from './AuthModal';
import { WalletModal } from './WalletModal';
import { Toast } from './Toast';

export function WebsiteLayout({ children }) {
  const { theme, activeScreen } = useApp();
  const isLanding = activeScreen === 'landing';

  if (isLanding) {
    return (
      <div className="landing-root" data-theme={theme} style={{ width: '100%', minHeight: '100vh', background: 'var(--bg)' }}>
        {children}
        <TwoFactorModal />
        <AuthModal />
        <WalletModal />
        <Toast />
      </div>
    );
  }

  return (
    <div className="website-wrapper" data-theme={theme}>
      {/* Official Sticky Web3 Top Navbar */}
      <Navbar />

      {/* Main Full-Width Content Container */}
      <main className="website-main-container">
        {children}
      </main>

      {/* Responsive Mobile Bottom Navigation Bar (Phone Screens <= 768px) */}
      <BottomNav />

      {/* Global Modals & Notifications */}
      <TwoFactorModal />
      <AuthModal />
      <WalletModal />
      <Toast />
    </div>
  );
}
