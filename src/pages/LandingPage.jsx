import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import '../styles/landing.css';

export function LandingPage() {
  const { openLoginModal, openRegisterModal, user, navigateTo, theme, toggleTheme } = useApp();
  const [amount, setAmount] = useState(50000);
  const [callbackEmail, setCallbackEmail] = useState('');
  const [callbackSubmitted, setCallbackSubmitted] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const chips = [10000, 50000, 250000, 500000];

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
            <a href="/" className="on" aria-current="page" onClick={(e) => { e.preventDefault(); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>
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
                <a href="/" className="mobile-nav-item on" onClick={(e) => { e.preventDefault(); setMobileMenuOpen(false); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>
                  <span>Investors</span>
                  <span className="dot-active">●</span>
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
              <span className="eyebrow">High return investment options in India</span>
              <h1>
                High return investment in India: put savings to work in <span className="hl">high RoI businesses</span>
              </h1>
              <p className="lead">
                Fixed deposits and savings accounts are steady, but they often trail the cost of living. UC Fincorp invests your capital in businesses that earn strong returns and credits your ROI to your wallet every day, with every credit visible in your account.
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '14px', margin: '32px 0 0' }}>
                <button onClick={user ? () => navigateTo('invest') : openRegisterModal} className="bf" type="button">
                  Start investing
                </button>
                <button onClick={() => scrollToSection('calc')} className="bt" type="button">
                  Estimate your returns
                </button>
              </div>
              <div className="tick">
                <span>
                  <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                    <path d="M5 12.5l4.5 4.5L19 7.5" />
                  </svg>
                  KYC-verified businesses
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
                  UPI and USD deposits
                </span>
              </div>
            </div>

            {/* Right Card: Guaranteed Return Badge */}
            <div style={{ flex: '1 1 380px', minWidth: 0, maxWidth: '460px', margin: '0 auto', width: '100%' }}>
              <div className="uc">
                <span className="tagc">UC Fincorp guaranteed return</span>
                <div className="big" style={{ marginTop: '16px' }}>
                  Up to 10% <span style={{ fontSize: '0.5em', fontWeight: 600, letterSpacing: 0 }}>per month</span>
                </div>
                <p style={{ fontSize: '15px', lineHeight: 1.6, color: 'var(--muted)', marginTop: '12px' }}>
                  Credited to your wallet daily, up to 0.45% a day. Guaranteed.
                </p>
                <div className="out" style={{ marginTop: '18px' }}>
                  <span>Typical fixed deposit</span>
                  <b className="num" style={{ fontSize: '18px' }}>6–8% a year</b>
                </div>
                <div className="out">
                  <span>RBI inflation target</span>
                  <b className="num" style={{ fontSize: '18px' }}>4% a year</b>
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

        {/* 4. Returns Calculator */}
        <section className="sec alt" id="calc">
          <div className="c">
            <span className="eyebrow">Returns calculator</span>
            <h2 className="h2">Monthly income investment calculator: see your guaranteed return in rupees</h2>
            <p className="lead">Pick an amount. The numbers below use UC Fincorp's guaranteed rate.</p>

            <div className="two">
              <div className="col">
                <div className="card" style={{ padding: '28px' }}>
                  <div className="hd" style={{ fontSize: '15px', fontWeight: 600 }}>
                    Amount you invest
                  </div>
                  <div role="group" aria-label="Investment amount" className="calc-chips-grid">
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

                  <div style={{ marginTop: '22px' }}>
                    <div className="out">
                      <span>Your capital</span>
                      <b className="num">{formatINR(amount)}</b>
                    </div>
                    <div className="out">
                      <span>Guaranteed daily ROI credit</span>
                      <b className="num">{formatINR(dailyRoi)}</b>
                    </div>
                    <div className="out">
                      <span>Guaranteed per month (22 credit days)</span>
                      <b className="num">{formatINR(monthlyRoi)}</b>
                    </div>
                  </div>
                  <p className="note" style={{ marginTop: '6px' }}>
                    Guaranteed rate: up to 0.45% a day. Before tax. Does not include reinvesting returns.
                  </p>
                </div>
              </div>

              <div className="col">
                <h3 className="hd" style={{ fontSize: '20px', fontWeight: 600 }}>
                  How the guaranteed return is built
                </h3>
                <p className="lead" style={{ fontSize: '16px' }}>
                  Daily ROI of up to 0.45%, credited on 22 days a month, comes to about 9.9%. That is where "up to 10% a month" comes from.
                </p>
                <p className="lead" style={{ fontSize: '16px' }}>
                  Your capital is placed in businesses that generate high returns on the money they receive, including smaller businesses that banks often turn away. Their returns are passed on to you.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* 5. Compare Your Options */}
        <section className="sec" id="compare">
          <div className="c">
            <span className="eyebrow">Compare your options</span>
            <h2 className="h2">FD vs savings account vs stocks vs real estate vs UC Fincorp</h2>
            <p className="lead">
              Compare high return investment options in India side by side, with what ₹1,00,000 can earn in one month.
            </p>

            <div className="card tw" style={{ marginTop: '36px' }}>
              <table className="cmp">
                <thead>
                  <tr>
                    <th>Option</th>
                    <th>Typical return</th>
                    <th>₹1,00,000 in one month</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>Savings account</td>
                    <td>2–3% a year</td>
                    <td className="num">₹167 – ₹250</td>
                  </tr>
                  <tr>
                    <td>Fixed deposit</td>
                    <td>6–8% a year</td>
                    <td className="num">₹500 – ₹667</td>
                  </tr>
                  <tr>
                    <td>Stocks</td>
                    <td>8–10% a year</td>
                    <td className="num">₹667 – ₹833</td>
                  </tr>
                  <tr>
                    <td>Real estate</td>
                    <td>8–10% a year</td>
                    <td className="num">₹667 – ₹833</td>
                  </tr>
                  <tr className="me">
                    <td>UC Fincorp (Guaranteed)</td>
                    <td>Up to 10% a month</td>
                    <td className="num">Up to ₹10,000</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="note" style={{ marginTop: '14px' }}>
              Indicative ranges before tax and fees. Annual rates are divided by twelve. RBI's inflation target is 4% a year with a tolerance band of 2–6%.
            </p>
          </div>
        </section>

        {/* 6. How It Works */}
        <section className="sec alt" id="how">
          <div className="c">
            <span className="eyebrow">How it works</span>
            <h2 className="h2">From signing up to withdrawing, step by step</h2>
            <div className="steps" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
              <div className="card step">
                <span className="nm num">1</span>
                <h3>Create and verify</h3>
                <p>Sign up, complete KYC and turn on 2FA so only you can move your money.</p>
              </div>
              <div className="card step">
                <span className="nm num">2</span>
                <h3>Deposit</h3>
                <p>Add funds in INR through UPI, or in USD.</p>
              </div>
              <div className="card step">
                <span className="nm num">3</span>
                <h3>Invest</h3>
                <p>Choose an investment package. You see the terms before you confirm.</p>
              </div>
              <div className="card step">
                <span className="nm num">4</span>
                <h3>Earn and withdraw</h3>
                <p>ROI is credited daily. Withdraw to your UPI ID or wallet with a 2FA code.</p>
              </div>
            </div>
          </div>
        </section>

        {/* 7. Safety and Transparency */}
        <section className="sec" id="safety">
          <div className="c">
            <span className="eyebrow">Safety and transparency</span>
            <h2 className="h2">Built so you can check every credit</h2>
            <div className="cards">
              <div className="card feat">
                <span className="fi">
                  <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                    <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" />
                  </svg>
                </span>
                <h3>KYC-verified businesses</h3>
                <p>Every invested business is identity-verified. Real people only.</p>
              </div>
              <div className="card feat">
                <span className="fi">
                  <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                    <path d="M6 11V8a6 6 0 0 1 12 0v3M5 11h14v10H5zM12 15v2" />
                  </svg>
                </span>
                <h3>2FA on withdrawals</h3>
                <p>Money leaves only after a one-time code from your authenticator app.</p>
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

        {/* 8. Questions (FAQ) */}
        <section className="sec alt" id="faq">
          <div className="c" style={{ maxWidth: '860px' }}>
            <span className="eyebrow">Questions</span>
            <h2 className="h2" style={{ marginBottom: '28px' }}>
              Investor questions, answered plainly
            </h2>

            <details className="fq">
              <summary>
                <span>What is the monthly return on UC Fincorp?</span>
                <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </summary>
              <p>
                Up to 10% a month is guaranteed, built from a daily ROI of up to 0.45% credited on 22 days a month. Read the Risk Disclosure page for details.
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
                ROI is credited to your wallet every day, so you can track monthly income from your investment and withdraw to your UPI ID or wallet.
              </p>
            </details>

            <details className="fq">
              <summary>
                <span>How does UC Fincorp compare with FD, mutual funds and bonds?</span>
                <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </summary>
              <p>
                Fixed deposits, mutual funds and bonds are common investment options in India. UC Fincorp invests in high RoI businesses and offers a higher guaranteed monthly rate. See the comparison table above.
              </p>
            </details>

            <details className="fq">
              <summary>
                <span>What is the minimum I can invest?</span>
                <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </summary>
              <p>
                Minimums depend on the package you choose. You see them before you confirm any investment.
              </p>
            </details>

            <details className="fq">
              <summary>
                <span>How is daily ROI calculated?</span>
                <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </summary>
              <p>
                ROI is a percentage of your invested amount, credited to your wallet each day. The guaranteed rate is up to 0.45% a day.
              </p>
            </details>

            <details className="fq">
              <summary>
                <span>How do I withdraw?</span>
                <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </summary>
              <p>
                Withdrawals go to your UPI ID or wallet and are confirmed with a 2FA code. Any timing or conditions are shown before you confirm.
              </p>
            </details>

            <details className="fq">
              <summary>
                <span>Is the return taxable?</span>
                <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </summary>
              <p>
                Returns may be taxable. Speak to a tax adviser about your situation.
              </p>
            </details>

            <details className="fq">
              <summary>
                <span>How is my account protected?</span>
                <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </summary>
              <p>
                Your account is protected with KYC verification and 2FA, and every transaction is recorded in your statement.
              </p>
            </details>
          </div>
        </section>

        {/* 9. Ready to Start CTA */}
        <section className="sec">
          <div className="c">
            <div className="cta">
              <div style={{ flex: '1 1 420px' }}>
                <h2 className="h2" style={{ marginTop: 0 }}>Ready to start?</h2>
                <p className="lead" style={{ marginTop: '10px' }}>
                  Create your account and complete KYC to begin. Questions first? Talk to a person.
                </p>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '14px' }}>
                <button onClick={user ? () => navigateTo('invest') : openRegisterModal} className="bf" type="button">
                  Start investing
                </button>
                <a href="#contact" onClick={(e) => { e.preventDefault(); scrollToSection('contact'); }} className="bt">
                  Talk to us
                </a>
              </div>
            </div>
          </div>
        </section>

        {/* 10. Connect With Us / Contact Us Section (Matches index.html#contact) */}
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
                    <span className="fi" style={{ width: '44px', height: '44px' }}>
                      <svg className="ic" aria-hidden="true" viewBox="0 0 24 24">
                        <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1 1A16 16 0 0 1 4 5a1 1 0 0 1 1-1" />
                      </svg>
                    </span>
                    <div>
                      <div style={{ fontSize: '13px', color: 'var(--muted)' }}>Phone</div>
                      <div style={{ fontWeight: 500 }}>
                        <a href="tel:+447402055613" style={{ color: 'inherit', textDecoration: 'none' }}>+447402055613</a>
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

      {/* 11. Footer */}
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
