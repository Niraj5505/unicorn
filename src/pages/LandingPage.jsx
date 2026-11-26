import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import '../styles/landing.css';

export function LandingPage() {
  const { openLoginModal, openRegisterModal, user, navigateTo, theme, toggleTheme } = useApp();
  const [amount, setAmount] = useState(100000);
  const [callbackEmail, setCallbackEmail] = useState('');
  const [callbackSubmitted, setCallbackSubmitted] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const chips = [10000, 100000, 500000, 1000000];

  const formatINR = (n) => {
    return '₹' + Math.round(n).toLocaleString('en-IN');
  };

  const dailyRoi = Math.round(amount * 0.0045);
  const monthlyRoi = Math.round(amount * 0.099);

  const scrollToSection = (id) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  useEffect(() => {
    if (window.location.hash === '#contact') {
      setTimeout(() => {
        scrollToSection('contact');
      }, 100);
    }
  }, []);

  const handleCallbackSubmit = (e) => {
    e.preventDefault();
    if (callbackEmail.trim()) {
      setCallbackSubmitted(true);
    }
  };

  return (
    <div className="landing-wrapper">
      {/* 1. Dedicated Header / Navbar */}
      <header className="nav">
        <div className="c">
          <a href="/" aria-label="UC Fincorp home" onClick={(e) => { e.preventDefault(); setMobileMenuOpen(false); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>
            <span className="lg">
              <svg width="34" height="36" viewBox="5 2 31 33.2" fill="none" aria-hidden="true" style={{ flex: 'none' }}>
                <defs>
                  <linearGradient id="gp101" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0" stopColor="#7F5CA6" />
                    <stop offset="0.55" stopColor="#B55CA9" />
                    <stop offset="1" stopColor="#CC80B0" />
                  </linearGradient>
                </defs>
                <path d="M10 16v7a10 10 0 0 0 20 0V13" stroke="url(#gp101)" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M30 3l-4.2 11h8.4z" fill="url(#gp101)" />
              </svg>
              <span className="wm" style={{ fontSize: '19px' }}>UC FINCORP</span>
            </span>
          </a>

          {/* Desktop Navigation Links */}
          <nav className="links desktop-nav" aria-label="Sections">
            <a href="/" className="on" onClick={(e) => { e.preventDefault(); setMobileMenuOpen(false); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>
              Home
            </a>
            <a href="/investors.html">
              Investors
            </a>
            <a href="/businesses.html">Businesses</a>
            <a href="/institutions.html">Institutions</a>
            <a href="/about.html">About us</a>
            <a href="#contact" onClick={(e) => { e.preventDefault(); scrollToSection('contact'); }}>
              Contact
            </a>
          </nav>

          {/* Action Buttons & Hamburger Toggle */}
          <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
            {user ? (
              <button onClick={() => navigateTo('home')} className="bf sm" type="button">
                Dashboard
              </button>
            ) : (
              <>
                <button onClick={openLoginModal} className="bt sm desktop-only-btn" type="button">
                  Log in
                </button>
                <button onClick={openRegisterModal} className="bf sm desktop-only-btn" type="button">
                  Start investing
                </button>
                <button onClick={openRegisterModal} className="bf sm mobile-only-btn" type="button" style={{ padding: '0 14px', height: '38px', fontSize: '13px' }}>
                  Start investing
                </button>
              </>
            )}

            {/* Theme Toggle Button */}
            <button
              type="button"
              className="theme-toggle-btn"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
            >
              {theme === 'dark' ? (
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <circle cx="12" cy="12" r="5" />
                  <line x1="12" y1="2" x2="12" y2="4" />
                  <line x1="12" y1="20" x2="12" y2="22" />
                  <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
                  <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
                  <line x1="2" y1="12" x2="4" y2="12" />
                  <line x1="20" y1="12" x2="22" y2="12" />
                  <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" />
                  <line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
                </svg>
              )}
            </button>

            {/* Hamburger Button for Small Screens */}
            <button
              type="button"
              className="hamburger-btn"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? (
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18"></line>
                  <line x1="6" y1="6" x2="18" y2="18"></line>
                </svg>
              ) : (
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="4" y1="7" x2="20" y2="7"></line>
                  <line x1="4" y1="12" x2="20" y2="12"></line>
                  <line x1="4" y1="17" x2="20" y2="17"></line>
                </svg>
              )}
            </button>
          </div>
        </div>

        {/* Mobile Dropdown Menu Drawer */}
        {mobileMenuOpen && (
          <>
            <div className="mobile-menu-backdrop" onClick={() => setMobileMenuOpen(false)} />
            <div className="mobile-menu-drawer">
              <nav className="mobile-menu-links">
                <a href="/" className="mobile-nav-item" onClick={(e) => { e.preventDefault(); setMobileMenuOpen(false); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>
                  <span>Home</span>
                  <span className="arr">›</span>
                </a>
                <a href="/investors.html" className="mobile-nav-item" onClick={() => setMobileMenuOpen(false)}>
                  <span>Investors</span>
                  <span className="arr">›</span>
                </a>
                <a href="/businesses.html" className="mobile-nav-item" onClick={() => setMobileMenuOpen(false)}>
                  <span>Businesses</span>
                  <span className="arr">›</span>
                </a>
                <a href="/institutions.html" className="mobile-nav-item" onClick={() => setMobileMenuOpen(false)}>
                  <span>Institutions</span>
                  <span className="arr">›</span>
                </a>
                <a href="/about.html" className="mobile-nav-item" onClick={() => setMobileMenuOpen(false)}>
                  <span>About us</span>
                  <span className="arr">›</span>
                </a>
                <a href="#contact" className="mobile-nav-item" onClick={(e) => { e.preventDefault(); setMobileMenuOpen(false); scrollToSection('contact'); }}>
                  <span>Contact</span>
                  <span className="arr">›</span>
                </a>
              </nav>

              <div className="mobile-menu-actions">
                {/* Theme toggle row */}
                <button
                  type="button"
                  onClick={toggleTheme}
                  className="mobile-nav-item"
                  style={{ border: '1px solid var(--border)', justifyContent: 'space-between', cursor: 'pointer', background: 'var(--surface2)' }}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    {theme === 'dark' ? (
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <circle cx="12" cy="12" r="5" />
                        <line x1="12" y1="2" x2="12" y2="4" /><line x1="12" y1="20" x2="12" y2="22" />
                        <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" /><line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
                        <line x1="2" y1="12" x2="4" y2="12" /><line x1="20" y1="12" x2="22" y2="12" />
                        <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" /><line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
                      </svg>
                    ) : (
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
                      </svg>
                    )}
                    {theme === 'dark' ? 'Light mode' : 'Dark mode'}
                  </span>
                  <span className="arr">›</span>
                </button>

                {user ? (
                  <button onClick={() => { setMobileMenuOpen(false); navigateTo('home'); }} className="bf" type="button" style={{ width: '100%', height: '48px' }}>
                    Dashboard
                  </button>
                ) : (
                  <>
                    <button onClick={() => { setMobileMenuOpen(false); openLoginModal(); }} className="bt" type="button" style={{ width: '100%', height: '48px' }}>
                      Log in
                    </button>
                    <button onClick={() => { setMobileMenuOpen(false); openRegisterModal(); }} className="bf" type="button" style={{ width: '100%', height: '48px' }}>
                      Start investing
                    </button>
                  </>
                )}
              </div>
            </div>
          </>
        )}
      </header>

      <main id="top">
        {/* 2. Hero Section */}
        <section className="hero">
          <div className="c">
            <div style={{ flex: '1 1 480px', minWidth: 0 }}>
              <span className="eyebrow">High return investment platform in India</span>
              <h1>
                Invest in <span className="hl">High RoI</span> <span className="hl">Businesses</span> with UC Fincorp
              </h1>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '14px', marginTop: '32px' }}>
                <button onClick={user ? () => navigateTo('invest') : openRegisterModal} className="bf" type="button">
                  Start investing
                </button>
                <button onClick={() => scrollToSection('how')} className="bt" type="button">
                  See how it works
                </button>
              </div>
              <div className="tick">
                <span>
                  <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                    <path d="M5 12.5l4.5 4.5L19 7.5" />
                  </svg>
                  KYC-verified accounts
                </span>
                <span>
                  <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                    <path d="M5 12.5l4.5 4.5L19 7.5" />
                  </svg>
                  2FA-protected withdrawals
                </span>
                <span>
                  <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                    <path d="M5 12.5l4.5 4.5L19 7.5" />
                  </svg>
                  Every credit in your statement
                </span>
              </div>
            </div>

            {/* Right Card: Estimate your monthly ROI Calculator */}
            <div style={{ flex: '1 1 380px', minWidth: 0, maxWidth: '460px', margin: '0 auto', width: '100%' }}>
              <div className="card mock">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                  <span className="hd" style={{ fontSize: '16px', fontWeight: 600 }}>Estimate your monthly ROI</span>
                </div>
                <label htmlFor="amt" style={{ display: 'block', fontSize: '14px', color: 'var(--muted)', marginTop: '20px' }}>
                  Investment amount
                </label>
                <div className="amtbox">
                  <span className="num" style={{ fontSize: '26px', fontWeight: 600, color: 'var(--muted)' }}>₹</span>
                  <input
                    id="amt"
                    className="num"
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    value={amount ? amount.toLocaleString('en-IN') : ''}
                    placeholder="0"
                    onChange={(e) => {
                      const num = parseInt(e.target.value.replace(/[^0-9]/g, ''), 10);
                      setAmount(isNaN(num) ? 0 : Math.min(10000000, num));
                    }}
                  />
                </div>
                <input
                  type="range"
                  aria-label="Investment amount slider"
                  min="10000"
                  max="1000000"
                  step="5000"
                  id="slide"
                  value={amount}
                  onChange={(e) => setAmount(Number(e.target.value))}
                  style={{ width: '100%', marginTop: '16px', height: '44px', accentColor: '#B55CA9', cursor: 'pointer' }}
                />
                <div className="note" style={{ display: 'flex', justifyContent: 'space-between', marginTop: '-4px' }}>
                  <span>₹10,000</span>
                  <span>₹10,00,000</span>
                </div>
                <div id="chips" role="group" aria-label="Quick amounts" className="calc-chips-grid">
                  {chips.map((val) => (
                    <button
                      key={val}
                      type="button"
                      className={`chp ${amount === val ? 'on' : ''}`}
                      aria-pressed={amount === val}
                      onClick={() => setAmount(val)}
                    >
                      {formatINR(val)}
                    </button>
                  ))}
                </div>
                <div style={{ marginTop: '20px', paddingTop: '18px', borderTop: '1px solid var(--divider)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '6px 14px 6px 10px', borderRadius: '999px', background: 'var(--grad)', color: '#FFFFFF', fontSize: '13px', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', boxShadow: '0 0 0 4px rgba(181,92,169,0.18)' }}>
                      <svg className="ic" aria-hidden="true" viewBox="0 0 24 24" style={{ width: '16px', height: '16px', stroke: '#FFFFFF' }}>
                        <path d="M5 12.5l4.5 4.5L19 7.5" />
                      </svg>
                      Guaranteed
                    </span>
                    <span style={{ fontSize: '14px', color: 'var(--muted)' }}>Monthly ROI at 9.9%</span>
                  </div>
                  <div className="num" style={{ fontSize: '46px', fontWeight: 700, letterSpacing: '-0.02em', lineHeight: 1.1, marginTop: '4px' }}>
                    {formatINR(monthlyRoi)}
                  </div>
                </div>
                <div style={{ marginTop: '12px' }}>
                  <div className="out">
                    <span>Daily credit (0.45%)</span>
                    <b className="num">{formatINR(dailyRoi)}</b>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 3. Stats Section */}
        <section className="stats" aria-label="UC Fincorp in numbers">
          <div className="c">
            <div className="grid">
              <div className="stat">
                <div className="v num">27+</div>
                <div className="l">Countries</div>
              </div>
              <div className="stat">
                <div className="v num">50L+</div>
                <div className="l">Investors</div>
              </div>
              <div className="stat">
                <div className="v num">32K+</div>
                <div className="l">Investments made</div>
              </div>
              <div className="stat">
                <div className="v num">₹17Cr+</div>
                <div className="l">Returns delivered to investors</div>
              </div>
            </div>
          </div>
        </section>

        {/* 4. Press / As Featured In Marquee */}
        <section className="press" aria-label="As featured in">
          <div className="c">
            <span className="eyebrow">As featured in</span>
            <div className="mq" aria-hidden="true">
              <div className="mt">
                <span className="pr">Business Insider</span>
                <span className="pr">Aaj Tak</span>
                <span className="pr">India Today</span>
                <span className="pr">Yahoo Finance</span>
                <span className="pr">CNBC</span>
                <span className="pr">NDTV</span>
                <span className="pr">Hindustan Times</span>
                <span className="pr">Business Insider</span>
                <span className="pr">Aaj Tak</span>
                <span className="pr">India Today</span>
                <span className="pr">Yahoo Finance</span>
                <span className="pr">CNBC</span>
                <span className="pr">NDTV</span>
                <span className="pr">Hindustan Times</span>
              </div>
            </div>
          </div>
        </section>

        {/* 5. For Investors Section */}
        <section className="sec alt" id="investors">
          <div className="c">
            <span className="eyebrow">For investors</span>
            <h2 className="h2">Your savings are in a race against inflation</h2>
            <p className="lead">
              Most familiar options earn a few percent a year. That is safe and steady, and after inflation it often leaves you standing still. Here is how they compare with UC Fincorp's guaranteed return.
            </p>

            <div className="two">
              <div className="col">
                <h3 className="hd" style={{ fontSize: '18px', fontWeight: 600, marginBottom: '22px' }}>
                  Typical annual returns
                </h3>
                <div className="br">
                  <div className="brt"><span>Savings account</span><b className="num">2–3% p.a.</b></div>
                  <div className="trk"><i style={{ width: '30%' }}></i></div>
                </div>
                <div className="br">
                  <div className="brt"><span>Fixed deposit (FD)</span><b className="num">6–8% p.a.</b></div>
                  <div className="trk"><i style={{ width: '80%' }}></i></div>
                </div>
                <div className="br">
                  <div className="brt"><span>Stocks</span><b className="num">8–10% p.a.</b></div>
                  <div className="trk"><i style={{ width: '100%' }}></i></div>
                </div>
                <div className="br">
                  <div className="brt"><span>Real estate</span><b className="num">8–10% p.a.</b></div>
                  <div className="trk"><i style={{ width: '100%' }}></i></div>
                </div>
                <div className="infl">
                  <span className="num" style={{ fontWeight: 700, color: 'var(--text)' }}>Inflation</span>
                  <span>RBI target is 4% a year, with a tolerance band of 2–6%. Returns below this lose buying power.</span>
                </div>
                <p className="note" style={{ marginTop: '14px' }}>
                  Ranges are indicative and vary by provider, tenure and market conditions.
                </p>
              </div>

              <div className="col">
                <div className="uc">
                  <span className="tagc">UC Fincorp guaranteed return</span>
                  <div className="big" style={{ marginTop: '16px' }}>
                    Up to 10% <span style={{ fontSize: '0.5em', fontWeight: 600, letterSpacing: 0 }}>per month</span>
                  </div>
                  <p style={{ fontSize: '15px', lineHeight: 1.6, color: 'var(--muted)', marginTop: '12px' }}>
                    ROI is credited to your wallet daily (up to 0.45% a day), which adds up to the monthly return.
                  </p>
                  <p className="hd" style={{ fontSize: '15px', fontWeight: 600, marginTop: '22px' }}>
                    What ₹1,00,000 could earn in one month
                  </p>
                  <table className="tbl">
                    <tbody>
                      <tr className="me">
                        <td>UC Fincorp (Guaranteed)</td>
                        <td className="num">Up to ₹10,000</td>
                      </tr>
                      <tr>
                        <td>Savings account (2–3% p.a.)</td>
                        <td className="num">₹167 – ₹250</td>
                      </tr>
                      <tr>
                        <td>Fixed deposit (6–8% p.a.)</td>
                        <td className="num">₹500 – ₹667</td>
                      </tr>
                      <tr>
                        <td>Stocks or real estate (8–10% p.a.)</td>
                        <td className="num">₹667 – ₹833</td>
                      </tr>
                    </tbody>
                  </table>
                  <p className="note" style={{ marginTop: '12px' }}>
                    Illustrative, before tax and fees. Annual rates divided by twelve.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 6. How It Works Section */}
        <section className="sec" id="how">
          <div className="c">
            <span className="eyebrow">How it works</span>
            <h2 className="h2">Three steps from signing up to your first credit</h2>
            <div className="steps">
              <div className="card step">
                <span className="nm num">1</span>
                <h3>Create and verify</h3>
                <p>Sign up and complete KYC. Turn on 2FA so only you can move your money.</p>
              </div>
              <div className="card step">
                <span className="nm num">2</span>
                <h3>Deposit and invest</h3>
                <p>Add funds in INR through UPI or in USD, then choose an investment package that suits you.</p>
              </div>
              <div className="card step">
                <span className="nm num">3</span>
                <h3>Earn and withdraw</h3>
                <p>See ROI credited to your wallet every day. Withdraw to your UPI ID or wallet with an OTP.</p>
              </div>
            </div>
          </div>
        </section>

        {/* 7. For Businesses Section */}
        <section className="sec alt" id="businesses">
          <div className="c">
            <div className="two" style={{ marginTop: 0 }}>
              <div className="col">
                <span className="eyebrow">For businesses</span>
                <h2 className="h2">Growth capital without the bank paperwork</h2>
                <p className="lead">
                  Banks can take weeks, ask for heavy documentation and often say no to smaller businesses. UC Fincorp invests in businesses that generate high returns, even when they are small, so a good business is not held back by a process that was not built for it.
                </p>
                <ul className="list" style={{ marginTop: '22px' }}>
                  <li>
                    <span className="ck">
                      <svg className="ic" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                    </span>
                    <span>Small and growing businesses are welcome, not just large corporates</span>
                  </li>
                  <li>
                    <span className="ck">
                      <svg className="ic" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                    </span>
                    <span>Lighter paperwork than a typical bank loan process</span>
                  </li>
                  <li>
                    <span className="ck">
                      <svg className="ic" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                    </span>
                    <span>Capital backed by your ability to generate returns</span>
                  </li>
                </ul>
              </div>

              <div className="col">
                <div className="card" style={{ padding: '28px' }}>
                  <span className="fi">
                    <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                      <path d="M3 6h18v12H3zM3 7l9 7 9-7" />
                    </svg>
                  </span>
                  <h3 className="hd" style={{ fontSize: '20px', fontWeight: 600, marginTop: '16px' }}>
                    Is your business a good fit?
                  </h3>
                  <p style={{ fontSize: '15px', lineHeight: 1.65, color: 'var(--muted)', marginTop: '10px' }}>
                    You are likely a fit if your business earns well on the money it has, you can show how more capital would raise those returns, and you are too small or too new for a conventional bank loan.
                  </p>
                  <p style={{ fontSize: '15px', lineHeight: 1.65, color: 'var(--muted)', marginTop: '12px' }}>
                    Tell us about your business in the form below. We will reply to discuss next steps.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 8. For Institutions Section */}
        <section className="sec" id="institutions">
          <div className="c">
            <span className="eyebrow">For institutions</span>
            <h2 className="h2">Diversify into high RoI businesses, with a clear way out</h2>
            <p className="lead">
              Family offices, treasuries and funds can allocate part of their portfolio to a diversified set of high RoI businesses, aiming for maximum return while keeping investment exit simple.
            </p>
            <div className="cards">
              <div className="card feat">
                <span className="fi">
                  <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                    <path d="M12 3l9 5-9 5-9-5zM3 13l9 5 9-5M3 17.5l9 5 9-5" />
                  </svg>
                </span>
                <h3>Diversified exposure</h3>
                <p>Spread allocation across many high RoI businesses instead of relying on a single asset class or counterparty.</p>
              </div>
              <div className="card feat">
                <span className="fi">
                  <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                    <path d="M3 17l6-6 4 4 8-8M15 7h6v6" />
                  </svg>
                </span>
                <h3>Higher return potential</h3>
                <p>Add a sleeve to your portfolio that offers guaranteed returns well above fixed income, bonds and listed equities.</p>
              </div>
              <div className="card feat">
                <span className="fi">
                  <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                    <path d="M14 4h6v16h-6M4 12h10m0 0l-3.5-3.5M14 12l-3.5 3.5" />
                  </svg>
                </span>
                <h3>Easy exit</h3>
                <p>Investment structures built so you can step out when you need liquidity, without long lock-ins or negotiation.</p>
              </div>
            </div>
            <div style={{ marginTop: '32px', display: 'flex', flexWrap: 'wrap', gap: '12px' }}>
              <a className="bf" href="/institutions.html">Explore for institutions</a>
              <a className="bt" href="#contact" onClick={(e) => { e.preventDefault(); scrollToSection('contact'); }}>
                Request an institutional brief
              </a>
            </div>
          </div>
        </section>

        {/* 9. Safety and Transparency Section */}
        <section className="sec alt" id="trust">
          <div className="c">
            <span className="eyebrow">Safety and transparency</span>
            <h2 className="h2">You should be able to check everything we say</h2>
            <p className="lead">
              Trust is earned in the details. Here is what protects your account, and where to find the record of every rupee.
            </p>
            <div className="cards">
              <div className="card feat">
                <span className="fi">
                  <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                    <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" />
                  </svg>
                </span>
                <h3>KYC-verified business</h3>
                <p>Every invested business is identity-verified. Real people only.</p>
              </div>
              <div className="card feat">
                <span className="fi">
                  <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                    <path d="M6 11V8a6 6 0 0 1 12 0v3M5 11h14v10H5zM12 15v2" />
                  </svg>
                </span>
                <h3>OTP on withdrawals</h3>
                <p>Money leaves your account only after a one-time code from your authenticator app.</p>
              </div>
              <div className="card feat">
                <span className="fi">
                  <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                    <path d="M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h7" />
                  </svg>
                </span>
                <h3>Every credit on record</h3>
                <p>Deposits and daily ROI credits appear as transactions, and your account statement is one tap away.</p>
              </div>
              <div className="card feat">
                <span className="fi">
                  <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                    <path d="M4 5h16v11H9l-5 4z" />
                  </svg>
                </span>
                <h3>Support in the app</h3>
                <p>Reach our team from your profile menu whenever something looks off.</p>
              </div>
            </div>
          </div>
        </section>

        {/* 10. Questions (FAQ) Section */}
        <section className="sec" id="faq">
          <div className="c" style={{ maxWidth: '860px' }}>
            <span className="eyebrow">Questions</span>
            <h2 className="h2" style={{ marginBottom: '28px' }}>
              Straight answers before you invest
            </h2>

            <details className="fq">
              <summary>
                <span>How does UC Fincorp generate returns?</span>
                <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </summary>
              <p>
                Investor capital is deployed into businesses that generate high returns on the money they receive, including smaller businesses that banks often turn away. The returns those businesses generate are passed on to investors as ROI credited to their wallet.
              </p>
            </details>

            <details className="fq">
              <summary>
                <span>Are the returns guaranteed?</span>
                <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </summary>
              <p>
                UC Fincorp guarantees ROI for 18 months. See the <a href="/risk-disclosure.html" style={{ textDecoration: 'underline' }}>Risk Disclosure</a> page for details.
              </p>
            </details>

            <details className="fq">
              <summary>
                <span>How do I deposit and withdraw?</span>
                <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </summary>
              <p>
                Deposit in INR through UPI, or in USD. Withdrawals go to your UPI ID or wallet and are confirmed with a 2FA code.
              </p>
            </details>

            <details className="fq">
              <summary>
                <span>Why do you ask for KYC?</span>
                <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </summary>
              <p>
                We verify every account so that only real, identified people can invest and withdraw. It protects you and other investors from impersonation and fraud.
              </p>
            </details>

            <details className="fq">
              <summary>
                <span>Can I see exactly what was credited to me?</span>
                <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </summary>
              <p>
                Yes. Each deposit and each daily ROI credit shows up as a transaction in your dashboard, and you can open your account statement from your profile.
              </p>
            </details>

            <details className="fq">
              <summary>
                <span>I run a business or an institution. How do we start?</span>
                <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </summary>
              <p>
                Leave your email in the form below, or write to us directly. A member of the team will reply to discuss your situation.
              </p>
            </details>

            <details className="fq">
              <summary>
                <span>Is UC Fincorp a monthly income investment option?</span>
                <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </summary>
              <p>
                ROI is credited to your wallet every day, so you can track monthly income from your investment. Returns are guaranteed, up to 10% a month.
              </p>
            </details>

            <details className="fq">
              <summary>
                <span>How is UC Fincorp different from FD, mutual funds and bonds?</span>
                <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </summary>
              <p>
                Fixed deposits, mutual funds and bonds are common investment options in India. UC Fincorp invests in high RoI businesses and offers a higher guaranteed monthly rate. Compare them on the <a href="/investors.html" style={{ textDecoration: 'underline' }}>investors page</a>.
              </p>
            </details>
          </div>
        </section>

        {/* 11. Connect With Us / Contact Us Section */}
        <section className="sec alt" id="contact">
          <div className="c">
            <div className="two" style={{ marginTop: 0 }}>
              <div className="col">
                <span className="eyebrow">Connect with us</span>
                <h2 className="h2">Talk to a person before you decide</h2>
                <p className="lead">
                  Have a question about investing, funding your business or allocating as an institution? Write to us or leave your email and we will get back to you.
                </p>
                <div style={{ marginTop: '26px' }}>
                  <div className="cinfo">
                    <span className="fi" style={{ width: '44px', height: '44px' }}>
                      <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                        <path d="M3 6h18v12H3zM3 7l9 7 9-7" />
                      </svg>
                    </span>
                    <div>
                      <div style={{ fontSize: '13px', color: 'var(--muted)' }}>Email</div>
                      <div style={{ fontWeight: 500 }}>
                        <a href="mailto:support@ucfincorp.com" style={{ color: 'inherit', textDecoration: 'none' }}>support@ucfincorp.com</a>
                      </div>
                    </div>
                  </div>
                  <div className="cinfo">
                    <svg width="44" height="44" viewBox="0 0 44 44" aria-hidden="true" style={{ flex: 'none', display: 'block', borderRadius: '11px' }}>
                      <defs>
                        <linearGradient id="waLogoGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#60F373" />
                          <stop offset="100%" stopColor="#24CD44" />
                        </linearGradient>
                      </defs>
                      <rect width="44" height="44" rx="11" fill="url(#waLogoGrad)" />
                      <path d="M22 9.5c-6.9 0-12.5 5.6-12.5 12.5 0 2.2.6 4.4 1.7 6.3L9.5 34.5l6.4-1.7c1.8 1 3.9 1.6 6.1 1.6 6.9 0 12.5-5.6 12.5-12.5S28.9 9.5 22 9.5zm0 22.7c-2 0-3.9-.5-5.5-1.5l-.4-.2-3.8 1 1-3.7-.3-.4c-1.1-1.7-1.7-3.7-1.7-5.7 0-5.8 4.7-10.5 10.5-10.5S32.5 16.2 32.5 22 27.8 32.2 22 32.2zm5.8-7.9c-.3-.2-1.9-.9-2.2-1-.3-.1-.5-.2-.7.2-.2.3-.8 1-1 1.2-.2.2-.4.2-.7.1-.3-.2-1.3-.5-2.6-1.6-1-.8-1.6-1.9-1.8-2.2-.2-.3 0-.5.1-.6.1-.1.3-.3.5-.5.2-.2.2-.3.3-.5.1-.2 0-.4 0-.5-.1-.2-.7-1.7-1-2.3-.3-.6-.5-.5-.7-.5h-.6c-.2 0-.5.1-.8.4-.3.3-1 1-1 2.5s1.1 2.9 1.2 3.1c.2.2 2.1 3.3 5.2 4.6.7.3 1.3.5 1.7.6.7.2 1.4.2 1.9.1.6-.1 1.9-.8 2.1-1.5.3-.7.3-1.4.2-1.5-.1-.1-.3-.2-.6-.4z" fill="#FFFFFF" />
                    </svg>
                    <div>
                      <div style={{ fontSize: '13px', color: 'var(--muted)' }}>WhatsApp</div>
                      <div style={{ fontWeight: 500 }}>
                        <a href="https://wa.me/447402055613" target="_blank" rel="noopener noreferrer" style={{ color: 'inherit', textDecoration: 'none' }}>+447402055613</a>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="col">
                <div className="card" style={{ padding: '28px' }}>
                  <h3 className="hd" style={{ fontSize: '20px', fontWeight: 600 }}>Request a callback</h3>
                  <p style={{ fontSize: '15px', color: 'var(--muted)', marginTop: '8px', lineHeight: 1.6 }}>
                    Enter your email and we will reach out.
                  </p>

                  {!callbackSubmitted ? (
                    <form onSubmit={handleCallbackSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px', marginTop: '20px' }}>
                      <label htmlFor="callback-email" style={{ fontSize: '14px', fontWeight: 500, color: 'var(--muted)' }}>
                        Your email
                      </label>
                      <input
                        id="callback-email"
                        className="field"
                        type="email"
                        required
                        value={callbackEmail}
                        onChange={(e) => setCallbackEmail(e.target.value)}
                        placeholder="you@example.com"
                        autoComplete="email"
                      />
                      <button className="bf" type="submit" style={{ width: '100%', height: '52px' }}>
                        Get in touch
                      </button>
                      <p className="note" style={{ display: 'flex', gap: '8px', alignItems: 'center', margin: 0 }}>
                        <span style={{ display: 'flex', color: 'var(--text)' }}>
                          <svg className="ic" aria-hidden="true" viewBox="0 0 24 24" style={{ width: '16px', height: '16px' }}>
                            <path d="M6 11V8a6 6 0 0 1 12 0v3M5 11h14v10H5zM12 15v2" />
                          </svg>
                        </span>
                        We use your email only to reply. We never share it.
                      </p>
                    </form>
                  ) : (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginTop: '20px', padding: '16px', background: 'var(--surface2)', borderRadius: '14px', border: '1px solid var(--border)' }}>
                      <span className="ck">
                        <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                          <path d="M5 12.5l4.5 4.5L19 7.5" />
                        </svg>
                      </span>
                      <div>
                        <div style={{ fontWeight: 600, color: 'var(--pos)' }}>Thanks, we have your email.</div>
                        <div style={{ fontSize: '14px', color: 'var(--muted)', marginTop: '2px' }}>A member of the team will get back to you.</div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* 12. Footer */}
      <footer className="foot">
        <div className="c">
          <div className="fg">
            <div style={{ flex: '2 1 280px' }}>
              <a href="/" aria-label="UC Fincorp home" onClick={(e) => { e.preventDefault(); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>
                <span className="lg">
                  <svg width="37" height="40" viewBox="5 2 31 33.2" fill="none" aria-hidden="true" style={{ flex: 'none' }}>
                    <defs>
                      <linearGradient id="gp102" x1="0" y1="0" x2="1" y2="1">
                        <stop offset="0" stopColor="#7F5CA6" />
                        <stop offset="0.55" stopColor="#B55CA9" />
                        <stop offset="1" stopColor="#CC80B0" />
                      </linearGradient>
                    </defs>
                    <path d="M10 16v7a10 10 0 0 0 20 0V13" stroke="url(#gp102)" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
                    <path d="M30 3l-4.2 11h8.4z" fill="url(#gp102)" />
                  </svg>
                  <span className="wm" style={{ fontSize: '21px' }}>UC FINCORP</span>
                </span>
              </a>
              <p style={{ fontSize: '15px', lineHeight: 1.65, color: 'var(--muted)', marginTop: '16px', maxWidth: '38ch' }}>
                Investing in high RoI businesses, for investors, businesses and institutions.
              </p>
            </div>

            <div className="fc">
              <h4>Invest</h4>
              <a href="/investors.html">For investors</a>
              <a href="#how" onClick={(e) => { e.preventDefault(); scrollToSection('how'); }}>How it works</a>
              <a href="#faq" onClick={(e) => { e.preventDefault(); scrollToSection('faq'); }}>FAQ</a>
            </div>

            <div className="fc">
              <h4>Partner</h4>
              <a href="/businesses.html">For businesses</a>
              <a href="/institutions.html">For institutions</a>
              <a href="#contact" onClick={(e) => { e.preventDefault(); scrollToSection('contact'); }}>Contact</a>
            </div>

            <div className="fc">
              <h4>Company</h4>
              <a href="/about.html">About us</a>
            </div>

            <div className="fc">
              <h4>Legal</h4>
              <a href="/risk-disclosure.html">Risk disclosure</a>
              <a href="/terms.html">Terms and conditions</a>
              <a href="/privacy.html">Privacy policy</a>
            </div>
          </div>

          <div className="legal">
            <p className="note">© 2026 UC Fincorp. All rights reserved.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
