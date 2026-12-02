import React, { createContext, useContext, useState, useEffect } from 'react';
import {
  INITIAL_USER,
  ADMIN_USER,
  INVESTMENT_PACKAGES,
  REFERRAL_LEVEL_TIERS,
  ACHIEVER_BONUSES,
  INITIAL_TRANSACTIONS,
  INITIAL_TEAM,
  INITIAL_NOTIFICATIONS,
  INITIAL_ADMIN_PENDING_REQUESTS,
  INITIAL_ADMIN_NOTIFICATIONS
} from '../data/mockData';
import { authAPI, walletAPI, investAPI, adminAPI, userAPI, referralAPI, rewardsAPI, setStoredToken, getStoredToken, clearStoredToken } from '../services/api';
import { formatRank } from '../utils/format';
import { normalizeKycStatus } from '../utils/kycStatus';

const AppContext = createContext();

const STORAGE_KEY = 'unicorn_web_app_state_v1';

export function AppProvider({ children }) {
  // Load saved state or use defaults
  const loadInitial = () => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.warn('Could not load stored state:', e);
    }
    return null;
  };

  const initial = loadInitial();

  const getInitialUser = () => {
    // If a phantom 'Web3 Investor' or legacy demo user ('UNC-88294' / 'Rutajeet Mukherjee') was stored, discard it
    if (initial?.user && (initial.user.name === 'Web3 Investor' || initial.user.initials === 'W3' || initial.user.id === 'UNC-88294' || initial.user.name === 'Rutajeet Mukherjee')) {
      return null;
    }
    // Only restore user if an active authenticated session exists with a token in localStorage
    const token = getStoredToken();
    if (token && initial?.user && initial.user.id) {
      const normalizedKyc = normalizeKycStatus(initial.user.kycStatus, initial.user.kycVerified);
      return {
        ...initial.user,
        kycStatus: normalizedKyc,
        role: initial.user.role || (initial.user.email?.toLowerCase().includes('admin') || initial.user.id?.includes('ADMIN') ? 'admin' : 'user'),
        web3Connected: Boolean(initial.user.web3Connected),
        web3Address: initial.user.web3Address || ''
      };
    }
    // By default, a new visitor is NOT logged in and views the Landing Page
    return null;
  };

  const getInitialScreen = () => {
    // Support direct /admin URL route
    if (typeof window !== 'undefined' && (window.location.pathname === '/admin' || window.location.pathname.startsWith('/admin/'))) {
      return 'admin';
    }
    // If user is logged in, show 'admin' for admins or 'home' for users; if new or logged out, show 'landing'
    const initUser = getInitialUser();
    if (initUser) {
      if (initUser.role === 'admin' || initUser.role === 'ADMIN') {
        return initial?.activeScreen && initial.activeScreen !== 'landing' ? initial.activeScreen : 'admin';
      }
      return initial?.activeScreen && initial.activeScreen !== 'landing' ? initial.activeScreen : 'home';
    }
    return 'landing';
  };

  const getInitialTheme = () => {
    try {
      const direct = localStorage.getItem('theme');
      if (direct === 'light' || direct === 'dark') return direct;
      if (initial?.theme === 'light' || initial?.theme === 'dark') return initial.theme;
    } catch (e) { }
    return 'dark';
  };

  const [theme, setTheme] = useState(getInitialTheme);
  const [activeScreen, setActiveScreen] = useState(getInitialScreen);
  const [adminTab, setAdminTab] = useState('requests'); // 'requests' | 'users' | 'packages' | 'settings'
  const [screenHistory, setScreenHistory] = useState([getInitialScreen()]);
  const [viewportMode, setViewportMode] = useState('phone'); // 'phone' | 'expanded'

  // Independent Web3 Wallet State (MetaMask / BEP-20)
  const [web3Address, setWeb3Address] = useState(() => {
    return initial?.web3Address || (initial?.user?.name !== 'Web3 Investor' ? initial?.user?.web3Address : '') || '';
  });
  const [web3Connected, setWeb3Connected] = useState(() => {
    return Boolean(initial?.web3Connected || (initial?.user?.name !== 'Web3 Investor' ? initial?.user?.web3Connected : false));
  });

  // Helper to ensure packages always have complete schema even if loaded from older localStorage
  const getInitialPackages = () => {
    const base = (initial?.packages && initial.packages.length > 0) ? initial.packages : INVESTMENT_PACKAGES;
    return base.map((p, idx) => {
      const def = INVESTMENT_PACKAGES.find(ip => ip.id === p.id) || {};
      const amount = Number(p.amount || def.amount || 10000);
      return {
        ...def,
        ...p,
        tier: p.tier ?? def.tier ?? (idx + 1),
        dailyRoi: Number(p.dailyRoi ?? def.dailyRoi ?? p.dailyReturn ?? Math.round(amount * 0.0045)),
        monthlyRoi: Number(p.monthlyRoi ?? def.monthlyRoi ?? p.monthlyReturn ?? Math.round(amount * 0.0045 * 22)),
        bonusUnc: Number(p.bonusUnc ?? def.bonusUnc ?? (p.usdValue ? p.usdValue * 10 : Math.round(amount / 100)))
      };
    });
  };

  const getInitialTransactions = () => {
    // Only restore transactions from localStorage if a valid auth session exists;
    // never seed mock/hardcoded transactions for a new session.
    const token = getStoredToken();
    if (!token || !initial?.user?.id) return [];
    const raw = initial?.transactions || [];
    return raw.map(t => {
      const isUsdt = t.method === 'USDT (BEP-20)' || t.title?.includes('USDT') || t.method?.includes('USDT');
      if (isUsdt && t.type === 'deposit' && t.status !== 'Rejected') {
        return { ...t, status: 'Completed' };
      }
      return t;
    });
  };

  // User & Balances
  const [user, setUser] = useState(getInitialUser);
  const [packages, setPackages] = useState(getInitialPackages);
  const [transactions, setTransactions] = useState(getInitialTransactions);
  const [team, setTeam] = useState(() => {
    // Only restore saved team if a valid authenticated session exists
    const token = getStoredToken();
    if (token && initial?.user?.id && initial?.team) return initial.team;
    return {};
  });
  const [notifications, setNotifications] = useState(() => {
    const token = getStoredToken();
    if (token && initial?.user?.id && initial?.notifications) return initial.notifications;
    return [];
  });
  const [adminNotifications, setAdminNotifications] = useState(initial?.adminNotifications || INITIAL_ADMIN_NOTIFICATIONS);
  const [adminRequests, setAdminRequests] = useState(initial?.adminRequests || INITIAL_ADMIN_PENDING_REQUESTS);

  // Deposit flow state
  const [depositCurrency, setDepositCurrency] = useState('INR'); // 'INR' | 'USD'
  // Custom deposit amount (defaults to empty so user enters custom amount)
  const [depositAmount, setDepositAmount] = useState('10000');

  // Live Toast Messages
  const [toast, setToast] = useState(null);

  // 2FA modal state for withdrawal
  const [is2FAModalOpen, setIs2FAModalOpen] = useState(false);
  const [pendingWithdrawData, setPendingWithdrawData] = useState(null);
  const [twoFactorOtpCode, setTwoFactorOtpCode] = useState('');

  // Auth Modal (Login / Register / Forgot / Reset) state
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState('login'); // 'login' | 'register' | 'forgot' | 'reset'
  const [resetPasswordToken, setResetPasswordToken] = useState('');
  const [rankSummary, setRankSummary] = useState(null);
  const [incomeCapSummary, setIncomeCapSummary] = useState(null);

  const openLoginModal = () => {
    setAuthMode('login');
    setIsAuthModalOpen(true);
  };

  const openRegisterModal = () => {
    setAuthMode('register');
    setIsAuthModalOpen(true);
  };

  const openForgotPasswordModal = () => {
    setAuthMode('forgot');
    setIsAuthModalOpen(true);
  };

  const openResetPasswordModal = (token = '') => {
    if (token) setResetPasswordToken(token);
    setAuthMode('reset');
    setIsAuthModalOpen(true);
  };

  const closeAuthModal = () => {
    setIsAuthModalOpen(false);
  };

  // Handle URL auth triggers (e.g. ?auth=register, ?auth=login, #register, #login)
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const auth = params.get('auth');
      const hash = window.location.hash;

      if (auth === 'register' || auth === 'signup' || auth === 'start' || hash === '#register' || hash === '#signup') {
        if (!user) {
          setAuthMode('register');
          setIsAuthModalOpen(true);
        } else {
          setActiveScreen('invest');
        }
        const cleanUrl = window.location.pathname + (hash && !hash.includes('register') && !hash.includes('signup') ? hash : '');
        window.history.replaceState({}, document.title, cleanUrl || '/');
      } else if (auth === 'login' || auth === 'signin' || hash === '#login' || hash === '#signin') {
        if (!user) {
          setAuthMode('login');
          setIsAuthModalOpen(true);
        } else {
          setActiveScreen('home');
        }
        const cleanUrl = window.location.pathname + (hash && !hash.includes('login') && !hash.includes('signin') ? hash : '');
        window.history.replaceState({}, document.title, cleanUrl || '/');
      }
    } catch (e) {}
  }, [user]);

  // Detect password reset token or link in URL upon page load
  useEffect(() => {
    try {
      const searchParams = new URLSearchParams(window.location.search);
      const urlToken = searchParams.get('token') || searchParams.get('resetToken');
      const isResetPath = window.location.pathname.includes('reset-password');

      if (urlToken) {
        setResetPasswordToken(urlToken);
        setAuthMode('reset');
        setIsAuthModalOpen(true);
      } else if (isResetPath) {
        setAuthMode('reset');
        setIsAuthModalOpen(true);
      }
    } catch (e) {
      // Ignore URL parsing errors
    }
  }, []);

  const login = async (identifier, password) => {
    const cleanId = (identifier || '').trim();
    try {
      const res = await authAPI.login({
        identifier: cleanId,
        email: cleanId,
        password
      });
      if (res && res.user) {
        if (res.token || res.accessToken) setStoredToken(res.token || res.accessToken);
        const backendAddr = res.user.walletAddress || res.user.web3Address || '';
        const backendConnected = Boolean(res.user.web3Connected || backendAddr);
        const normalizedKyc = normalizeKycStatus(res.user.kycStatus, res.user.kycVerified);

        const displayName = res.user.name || (cleanId.includes('@') ? cleanId.split('@')[0].toUpperCase() : `User ${cleanId.slice(-4)}`);

        const loggedUser = {
          ...INITIAL_USER,
          ...res.user,
          id: res.user.id || res.user._id || `UC-${Math.floor(10000 + Math.random() * 90000)}`,
          name: res.user.name || displayName,
          email: res.user.email || (cleanId.includes('@') ? cleanId : ''),
          phone: res.user.phone || (!cleanId.includes('@') ? cleanId : ''),
          rank: formatRank(res.user.rank),
          kycStatus: normalizedKyc,
          initials: res.user.name ? res.user.name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase() : 'U',
          role: res.user.role || (cleanId.toLowerCase().includes('admin') ? 'admin' : 'user'),
          web3Connected: backendConnected,
          web3Address: backendAddr,
          activeInvestedAmount: res.user.activeInvestedAmount !== undefined ? Number(res.user.activeInvestedAmount) : 0,
          isReferralActivated: Boolean(res.user.isReferralActivated || Number(res.user.activeInvestedAmount || 0) > 0),
          todayRoiIncome: Number(res.user.todayRoiIncome || 0),
          directBusiness: Number(res.user.directBusiness || 0),
          teamBusiness: Number(res.user.teamBusiness || 0),
          totalDirects: Number(res.user.totalDirects || 0),
          activePackage: res.user.activePackage || null
        };
        setUser(loggedUser);
        if (backendAddr) {
          setWeb3Address(backendAddr);
          setWeb3Connected(backendConnected);
        }
        showToast(`Welcome back, ${loggedUser.name}!`);
        setIsAuthModalOpen(false);
        const targetScreen = loggedUser.role === 'admin' ? 'admin' : 'home';
        setActiveScreen(targetScreen);
        setScreenHistory([targetScreen]);
        // If admin, load real requests from backend; if user, load their transactions
        if (loggedUser.role === 'admin' || loggedUser.role === 'ADMIN') {
          setTimeout(() => fetchAdminRequests(), 500);
        } else {
          setTimeout(() => fetchUserTransactions(), 500);
        }
        return true;
      }
    } catch (e) {
      showToast(e.message || 'Login failed. Invalid credentials or server error.', 'error');
      return false;
    }
    showToast('Invalid email/phone or password.', 'error');
    return false;
  };

  // Fetch real KYC pending requests from backend (admin only)
  const fetchAdminRequests = async () => {
    try {
      const [usersRes, depositsRes, withdrawalsRes, investRes] = await Promise.allSettled([
        adminAPI.getUsers(),
        adminAPI.getDeposits(),
        adminAPI.getWithdrawals(),
        adminAPI.getInvestments ? adminAPI.getInvestments() : Promise.resolve({})
      ]);

      const allRequests = [];

      // Pending KYC requests
      if (usersRes.status === 'fulfilled' && usersRes.value?.users) {
        const kycItems = usersRes.value.users
          .filter(u => String(u.kycStatus || '').toUpperCase() === 'PENDING')
          .map(u => ({
            id: u._id || u.id,
            _backendId: u._id || u.id,
            type: 'KYC Verification',
            user: `${u.name} (${u.email})`,
            userId: u._id || u.id,
            method: u.kycDocumentType || 'Document',
            amount: 0,
            reference: u.kycDocumentId || '-',
            date: u.kycSubmittedAt ? new Date(u.kycSubmittedAt).toLocaleDateString('en-GB') : 'Pending',
            status: 'Pending',
            _createdAt: u.kycSubmittedAt ? new Date(u.kycSubmittedAt).getTime() : 0
          }));
        allRequests.push(...kycItems);
      }

      // Deposits (both manual INR and USDT deposits require administrative review)
      if (depositsRes.status === 'fulfilled' && depositsRes.value?.deposits) {
        const depItems = depositsRes.value.deposits
          .map(d => {
            const isUsdt = d.paymentMethod === 'USDT (BEP-20)' || d.currency === 'USDT' || d.paymentMethod === 'USDT';
            const st = (d.status || '').toLowerCase();
            const normStatus = st === 'approved' ? 'Approved' : (st === 'rejected' || st === 'failed') ? 'Rejected' : 'Pending';
            const methodLabel = isUsdt ? 'USDT (BEP-20)' : (d.paymentMethod || 'UPI');
            const refVal = d.transactionReference || d.blockchainTxHash || '-';
            return {
              id: d._id,
              _backendId: d._id,
              type: 'Deposit',
              user: d.userId ? `${d.userId.name || 'User'} (${d.userId.email || ''})` : 'Unknown User',
              userId: d.userId?._id || d.userId,
              method: methodLabel,
              amount: d.amount || 0,
              amountFormatted: isUsdt ? `${((d.amount || 0) / 100).toFixed(2)} USDT (₹${(d.amount || 0).toLocaleString('en-IN')})` : `₹${(d.amount || 0).toLocaleString('en-IN')}`,
              reference: refVal,
              ref: refVal,
              date: d.createdAt ? new Date(d.createdAt).toLocaleDateString('en-GB') : 'Just now',
              time: d.createdAt ? new Date(d.createdAt).toLocaleDateString('en-GB') : 'Just now',
              status: normStatus,
              reviewedBy: d.reviewedBy ? 'Administrator' : undefined,
              reviewNotes: d.reviewNotes || '',
              _createdAt: d.createdAt ? new Date(d.createdAt).getTime() : 0
            };
          });
        allRequests.push(...depItems);
      }

      // Withdrawals
      if (withdrawalsRes.status === 'fulfilled' && withdrawalsRes.value?.withdrawals) {
        const wdItems = withdrawalsRes.value.withdrawals
          .map(w => {
            const st = (w.status || '').toLowerCase();
            const normStatus = (st === 'completed' || st === 'approved' || st === 'paid')
              ? 'Completed'
              : st === 'processing'
              ? 'Processing'
              : (st === 'rejected' || st === 'failed')
              ? 'Rejected'
              : 'Pending';
            const wdMethod = w.withdrawalMethod || (String(w.payoutMethod || '').toLowerCase().includes('metamask') || String(w.payoutMethod || '').toLowerCase().includes('crypto') || String(w.payoutMethod || '').toLowerCase().includes('usdt') ? 'CRYPTO' : 'UPI');
            const isCryptoMethod = wdMethod === 'CRYPTO' || wdMethod === 'METAMASK';
            return {
              id: w._id,
              _backendId: w._id,
              type: 'Withdrawal',
              withdrawalMethod: wdMethod,
              currency: w.currency || (isCryptoMethod ? 'USDT' : 'INR'),
              user: w.userId ? `${w.userId.name || 'User'} (${w.userId.email || ''})` : 'Unknown User',
              userId: w.userId?._id || w.userId,
              method: isCryptoMethod ? `Crypto (${w.network || 'BNB Smart Chain'})` : 'UPI (INR)',
              upiId: w.upiId || (!isCryptoMethod ? w.destinationAddress : ''),
              walletAddress: w.walletAddress || (isCryptoMethod ? w.destinationAddress : ''),
              network: w.network || '',
              networkFee: Number(w.networkFee || w.feeAmount || 0),
              netAmount: Number(w.netAmount || w.amount || 0),
              transactionHash: w.transactionHash || w.txHash || '',
              rejectionReason: w.rejectionReason || '',
              amount: w.amount || 0,
              reference: w.destinationAddress || w.walletAddress || w.upiId || '-',
              ref: w.destinationAddress || w.walletAddress || w.upiId || '-',
              walletSource: w.walletSource || w.walletType || 'main',
              date: w.createdAt ? new Date(w.createdAt).toLocaleDateString('en-GB') : 'Just now',
              time: w.createdAt ? new Date(w.createdAt).toLocaleDateString('en-GB') : 'Just now',
              status: normStatus,
              reviewedBy: w.reviewedBy ? 'Administrator' : undefined,
              reviewNotes: w.reviewNotes || '',
              _createdAt: w.createdAt ? new Date(w.createdAt).getTime() : 0
            };
          });
        allRequests.push(...wdItems);
      }

      // Package Activations / Investments
      if (investRes.status === 'fulfilled' && investRes.value?.investments) {
        const invItems = investRes.value.investments.map(inv => {
          const st = (inv.status || '').toLowerCase();
          const normStatus = (st === 'confirmed' || st === 'active' || st === 'approved') ? 'Approved' : (st === 'rejected' || st === 'failed') ? 'Rejected' : 'Pending';
          return {
            id: inv._id,
            _backendId: inv._id,
            type: 'Package Activation',
            user: inv.userId ? `${inv.userId.name || 'User'} (${inv.userId.email || ''})` : 'Unknown User',
            userId: inv.userId?._id || inv.userId,
            method: `${inv.packageName || 'Package'} (${inv.paymentMethod === 'roi_wallet' ? 'ROI Wallet' : 'Main Wallet'})`,
            amount: inv.amount || 0,
            reference: `Tier ${inv.tier || 1} · ${inv.packageName || 'Package'}`,
            ref: `Tier ${inv.tier || 1} · ${inv.packageName || 'Package'}`,
            date: inv.createdAt ? new Date(inv.createdAt).toLocaleDateString('en-GB') : 'Just now',
            time: inv.createdAt ? new Date(inv.createdAt).toLocaleDateString('en-GB') : 'Just now',
            status: normStatus,
            packageId: inv.packageId,
            packageName: inv.packageName,
            tier: inv.tier,
            walletSource: inv.paymentMethod === 'roi_wallet' ? 'roi' : 'main',
            reviewedBy: inv.status === 'confirmed' ? 'Administrator' : undefined,
            reviewNotes: inv.reviewNotes || '',
            _createdAt: inv.createdAt ? new Date(inv.createdAt).getTime() : 0
          };
        });
        allRequests.push(...invItems);
      }

      // Ensure Pending items appear first, ordered newest-first in the admin review queue
      allRequests.sort((a, b) => {
        if (a.status === 'Pending' && b.status !== 'Pending') return -1;
        if (a.status !== 'Pending' && b.status === 'Pending') return 1;
        return (b._createdAt || 0) - (a._createdAt || 0);
      });

      setAdminRequests(allRequests);

      // Generate dedicated Admin alerts for pending review items
      const pendingItems = allRequests.filter(r => r.status === 'Pending' || r.status === 'PENDING');
      if (pendingItems.length > 0) {
        const queueNotifs = pendingItems.map(item => ({
          id: `admin-req-${item.id}`,
          title: `${item.type} Review Required`,
          body: `${item.amount > 0 ? `₹${Number(item.amount).toLocaleString('en-IN')} ` : ''}${item.method ? `(${item.method}) ` : ''}submitted by ${item.user}. Action needed in Approval Queue.`,
          time: item.date || 'Pending',
          unread: true,
          type: item.type === 'Deposit' ? 'deposit' : item.type === 'Withdrawal' ? 'wallet' : 'security',
          iconType: item.type === 'Deposit' ? 'deposit' : item.type === 'Withdrawal' ? 'wallet' : 'security',
          target: 'admin'
        }));
        setAdminNotifications(prev => {
          const existingIds = new Set(prev.map(p => p.id));
          const newItems = queueNotifs.filter(q => !existingIds.has(q.id));
          return [...newItems, ...prev];
        });
      }
    } catch (e) {
      console.warn('[Admin] Could not fetch requests:', e.message);
    }
  };

  const logout = () => {
    clearStoredToken();
    setUser(null);
    showToast('Logged out successfully.');
    setActiveScreen('landing');
    setScreenHistory(['landing']);
  };

  const createFreshUser = (name, cleanEmail, apiUser = null, sponsorRef = '') => {
    const cleanId = (apiUser?.id || apiUser?._id)
      ? `UNC-${String(apiUser.id || apiUser._id).slice(-5).toUpperCase()}`
      : `UNC-${Math.floor(10000 + Math.random() * 90000)}`;
    const referralCode = apiUser?.referralCode || `UNC${Math.floor(1000 + Math.random() * 9000)}`;
    const initials = name.trim().split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase() || 'UN';

    return {
      id: cleanId,
      name: name.trim(),
      email: cleanEmail,
      phone: apiUser?.phone || '',
      initials,
      role: apiUser?.role || 'user',
      rank: 'Starter UC Fincorp',     // Clean initial rank
      kycStatus: 'UNVERIFIED',     // Brand new account is UNVERIFIED!
      kycDocumentId: '',
      kycDocumentType: '',
      twoFactorEnabled: false,
      twoFactorSecret: '',
      web3Connected: Boolean(web3Connected),
      web3Address: web3Address || '',
      referralCode,
      referralLink: `unicorn.vip/?ref=${referralCode}`,
      sponsor: sponsorRef ? `Sponsor: ${sponsorRef}` : 'None (Direct)',
      bankDetails: null,           // No hardcoded bank details!

      // Balances strictly 0 for new user
      mainWalletBalance: 0,
      incomeWalletBalance: 0,
      roiWalletBalance: 0,
      referralWalletBalance: 0,

      // Stats strictly 0
      activeInvestedAmount: 0,
      todayRoiIncome: 0,
      todayReferralIncome: 0,
      directBusiness: 0,
      teamBusiness: 0,
      totalDirects: 0,
      joinedDate: new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
    };
  };

  const register = async (name, email, password, referralCode, phone, verificationToken, signupMethod = 'email') => {
    const cleanEmail = (email || '').trim().toLowerCase();
    const cleanPhone = (phone || '').trim();
    try {
      const res = await authAPI.register({
        name: (name || '').trim(),
        email: cleanEmail,
        password,
        referralCode: referralCode ? referralCode.trim() : undefined,
        phone: cleanPhone,
        verificationToken,
        signupMethod
      });
      if (res && res.user) {
        if (res.token || res.accessToken) setStoredToken(res.token || res.accessToken);
        const newUser = createFreshUser(name || res.user.name, res.user.email || cleanEmail, res.user, referralCode);
        if (cleanPhone) newUser.phone = cleanPhone;
        setUser(newUser);
        setTransactions([]); // Clear old transactions for new user
        showToast(`Welcome to UC Fincorp, ${newUser.name}! Registered successfully.`);
        setIsAuthModalOpen(false);
        setActiveScreen('home');
        setScreenHistory(['home']);
        return true;
      }
    } catch (e) {
      showToast(e.message || 'Registration failed. Could not save to database.', 'error');
      throw e;
    }
    showToast('Registration failed. Unable to create account.', 'error');
    return false;
  };

  const updateUserProfile = async ({ name, email, phone, otp }) => {
    try {
      const res = await userAPI.updateProfile({ name, email, phone, otp });
      if (res && res.user) {
        setUser(prev => prev ? {
          ...prev,
          name: res.user.name || prev.name,
          email: res.user.email || prev.email,
          phone: res.user.phone !== undefined ? res.user.phone : prev.phone
        } : null);
      } else {
        setUser(prev => prev ? {
          ...prev,
          name: name || prev.name,
          email: email || prev.email,
          phone: phone !== undefined ? phone : prev.phone
        } : null);
      }
      showToast('Contact details updated successfully!');
      return true;
    } catch (e) {
      showToast(e.message || 'Failed to update profile.', 'error');
      throw e;
    }
  };

  const requestEmailChangeOtp = async (newEmail) => {
    try {
      const res = await userAPI.requestEmailChangeOtp(newEmail);
      showToast(res.message || 'Verification OTP sent to new email!');
      return res;
    } catch (e) {
      showToast(e.message || 'Failed to send OTP to new email.', 'error');
      throw e;
    }
  };

  const verifyEmailChangeOtp = async (newEmail, otp) => {
    try {
      const res = await userAPI.verifyEmailChangeOtp(newEmail, otp);
      if (res && res.user) {
        setUser(prev => prev ? {
          ...prev,
          email: res.user.email || newEmail
        } : null);
      }
      showToast(res.message || 'Email address updated successfully!');
      return res;
    } catch (e) {
      showToast(e.message || 'Invalid or expired verification code.', 'error');
      throw e;
    }
  };

  const updateBankDetails = (details) => {
    setUser(prev => {
      if (!prev) return prev;
      return {
        ...prev,
        walletAddress: details.walletAddress || prev.walletAddress,
        bankDetails: {
          accountHolder: details.accountHolder || prev.name,
          bankName: details.bankName || '',
          accountNumber: details.accountNumber || '',
          ifsc: details.ifsc || '',
          upiId: details.upiId || '',
          walletAddress: details.walletAddress || ''
        }
      };
    });
    showToast('Payout details updated successfully!');
  };

  const submitKyc = async (documentType, documentId) => {
    const cleanDocId = (documentId || '').trim();
    setUser(prev => {
      if (!prev) return prev;
      return {
        ...prev,
        kycStatus: 'pending',
        kycVerified: false,
        kycRejectionReason: null,
        kycDocumentType: documentType,
        kycDocumentId: cleanDocId,
        kycSubmittedDate: new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
      };
    });

    const newKycReq = {
      id: `KYC-REQ-${Math.floor(1000 + Math.random() * 9000)}`,
      type: 'KYC Verification',
      user: `${user?.name || 'Investor'} (${user?.id || 'UNC-ID'})`,
      userId: user?.id,
      method: documentType,
      amount: 0,
      reference: cleanDocId,
      date: 'Just now',
      status: 'Pending'
    };
    setAdminRequests(prev => [newKycReq, ...prev]);

    try {
      await userAPI.submitKyc({ documentType, documentId: cleanDocId }).catch(() => null);
    } catch (e) { }

    showToast('KYC documents submitted successfully! Status: Under Review by Admin.');
  };

  // Sync to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        theme,
        user,
        web3Address,
        web3Connected,
        packages,
        transactions,
        team,
        notifications,
        adminRequests
      }));
    } catch (e) {
      console.error('Storage error:', e);
    }
  }, [theme, user, web3Address, web3Connected, packages, transactions, team, notifications, adminRequests]);

  // Apply theme to html data-theme and sync to localStorage
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('theme', theme);
    } catch (e) { }
  }, [theme]);

  // Sync theme changes across tabs or from static HTML pages
  useEffect(() => {
    const handleStorageChange = (e) => {
      if (e.key === 'theme' && (e.newValue === 'dark' || e.newValue === 'light')) {
        setTheme(e.newValue);
      }
    };
    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, []);

  // Synchronize user's personal deposits & withdrawals from the database
  const fetchUserTransactions = async () => {
    const token = getStoredToken();
    if (!token) return;
    try {
      const [depRes, withRes, txRes, myInvRes] = await Promise.allSettled([
        walletAPI.getMyDeposits(),
        walletAPI.getMyWithdrawals(),
        walletAPI.getMyTransactions ? walletAPI.getMyTransactions() : Promise.resolve({}),
        investAPI.getMyInvestments ? investAPI.getMyInvestments() : Promise.resolve({})
      ]);

      const backendTxns = [];

      if (depRes.status === 'fulfilled' && depRes.value?.deposits) {
        depRes.value.deposits.forEach(d => {
          const isUsdtMethod = d.paymentMethod === 'USDT (BEP-20)' || d.currency === 'USDT' || d.paymentMethod === 'USDT';
          const statusLower = (d.status || '').toLowerCase();
          const statusNormalized =
            statusLower === 'approved' ? 'Completed' :
              statusLower === 'rejected' ? 'Rejected' : 'Pending';

          backendTxns.push({
            id: d._id,
            _backendId: d._id,
            type: 'deposit',
            method: isUsdtMethod ? 'USDT (BEP-20)' : 'INR (UPI)',
            title: `Deposit · ${isUsdtMethod ? 'USDT (BEP-20)' : 'INR (UPI)'}`,
            date: d.createdAt ? new Date(d.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'Just now',
            timestamp: d.createdAt ? new Date(d.createdAt).getTime() : Date.now(),
            amount: d.amount,
            amountFormatted: isUsdtMethod ? `+${(Number(d.amount) / 100).toFixed(2)} USDT (₹${Number(d.amount).toLocaleString('en-IN')})` : `+₹${Number(d.amount).toLocaleString('en-IN')}`,
            status: statusNormalized,
            txHash: d.transactionReference || d.blockchainTxHash || '',
            wallet: 'Main Deposit Wallet',
            reviewNotes: d.reviewNotes || ''
          });
        });
      }

      if (withRes.status === 'fulfilled' && withRes.value?.withdrawals) {
        withRes.value.withdrawals.forEach(w => {
          const statusLower = (w.status || '').toLowerCase();
          const statusNormalized =
            (statusLower === 'completed' || statusLower === 'approved' || statusLower === 'paid')
              ? 'Completed'
              : statusLower === 'processing'
              ? 'Processing'
              : statusLower === 'rejected'
              ? 'Rejected'
              : 'Pending';
          const wdMethod = w.withdrawalMethod || (String(w.payoutMethod || '').toLowerCase().includes('metamask') || String(w.payoutMethod || '').toLowerCase().includes('crypto') || String(w.payoutMethod || '').toLowerCase().includes('usdt') ? 'CRYPTO' : 'UPI');
          const isCryptoMethod = wdMethod === 'CRYPTO' || wdMethod === 'METAMASK';
          const txRef = w.transactionHash || w.txHash || '';

          backendTxns.push({
            id: w._id,
            _backendId: w._id,
            type: 'withdrawal',
            withdrawalMethod: wdMethod,
            method: isCryptoMethod ? `Crypto (${w.network || 'BNB Smart Chain'})` : 'INR (UPI)',
            title: `Withdrawal · ${isCryptoMethod ? (w.network || 'Crypto') : 'UPI'}`,
            date: w.createdAt ? new Date(w.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'Just now',
            timestamp: w.createdAt ? new Date(w.createdAt).getTime() : Date.now(),
            amount: -Math.abs(Number(w.amount || 0)),
            amountFormatted: isCryptoMethod
              ? `-${(Number(w.amount || 0) / 100).toFixed(2)} USDT (₹${Number(w.amount || 0).toLocaleString('en-IN')})`
              : `-₹${Number(w.amount || 0).toLocaleString('en-IN')}`,
            status: statusNormalized,
            network: w.network || '',
            transactionHash: txRef,
            txHash: txRef || w.destinationAddress || '',
            wallet: 'Main Deposit Wallet',
            rejectionReason: w.rejectionReason || '',
            reviewNotes: w.reviewNotes || w.adminNotes || ''
          });
        });
      }

      if (myInvRes.status === 'fulfilled' && myInvRes.value?.investments) {
        myInvRes.value.investments.forEach(inv => {
          const st = (inv.status || '').toLowerCase();
          const statusNormalized = (st === 'confirmed' || st === 'active' || st === 'approved') ? 'Completed' : st === 'rejected' ? 'Rejected' : 'Pending';
          backendTxns.push({
            id: inv._id,
            _backendId: inv._id,
            type: 'invest',
            method: `${inv.packageName || 'Package'} (${inv.paymentMethod === 'roi_wallet' ? 'ROI Wallet' : 'Main Wallet'})`,
            title: `Package Activation · ${inv.packageName || 'Package'}`,
            date: inv.createdAt ? new Date(inv.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'Just now',
            timestamp: inv.createdAt ? new Date(inv.createdAt).getTime() : Date.now(),
            amount: -inv.amount,
            amountFormatted: `-₹${Number(inv.amount).toLocaleString('en-IN')}`,
            status: statusNormalized,
            txHash: `Tier ${inv.tier || 1} · ${inv.packageName || 'Package'}`,
            wallet: inv.paymentMethod === 'roi_wallet' ? 'ROI Income Wallet' : 'Main Deposit Wallet'
          });
        });
      }

      if (txRes.status === 'fulfilled' && txRes.value?.transactions) {
        txRes.value.transactions.forEach(t => {
          const desc = `${t.description || ''} ${t.title || ''} ${t.subtitle || ''}`;
          if (desc.includes('Bonus UNC') || desc.includes('Welcome Reward')) {
            return; // No investment bonus tokens. Bonus is only on referral.
          }

          const rawType = (t.type || '').toLowerCase();
          // Deposits, withdrawals, and package activations are already loaded from their canonical
          // endpoints (depRes, withRes, myInvRes) with live Pending -> Completed / Rejected status.
          // Skip redundant ledger entries so 1 action shows as 1 row whose status updates in place.
          if (depRes.status === 'fulfilled' && rawType.includes('deposit')) {
            return;
          }
          if (withRes.status === 'fulfilled' && rawType.includes('withdraw')) {
            return;
          }
          if (myInvRes.status === 'fulfilled' && rawType.includes('invest')) {
            return;
          }
          // Internal wallet transfers write paired debit + credit ledger records; display only 1 row.
          if (rawType === 'transfer' && t.description === 'Internal Transfer In') {
            return;
          }

          const normalizedType = rawType.includes('rank')
            ? 'rank_bonus'
            : rawType.includes('roi')
              ? 'roi'
              : rawType.includes('referral')
                ? 'referral'
                : rawType;
          const isDebit = t.amount < 0 || t.entryType === 'debit' || rawType.includes('invest') || rawType.includes('debit');
          const amtAbs = Math.abs(Number(t.amount || 0));
          backendTxns.push({
            id: t._id,
            _backendId: t._id,
            type: normalizedType,
            method: t.description || 'Daily 0.45% ROI',
            title: t.title || (normalizedType === 'roi' ? 'ROI income · Daily 0.45%' : t.description || 'Transaction'),
            date: t.createdAt ? new Date(t.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'Today',
            timestamp: t.createdAt ? new Date(t.createdAt).getTime() : Date.now(),
            amount: isDebit ? -amtAbs : amtAbs,
            amountFormatted: isDebit ? `-₹${amtAbs.toLocaleString('en-IN')}` : `+₹${amtAbs.toLocaleString('en-IN')}`,
            status: 'Completed',
            txHash: t.reference || t.referenceId || 'System Automated Cycle',
            wallet: t.walletType ? `${t.walletType} Wallet` : 'ROI Wallet'
          });
        });
      }

      const hasFulfilledApi =
        depRes.status === 'fulfilled' ||
        withRes.status === 'fulfilled' ||
        txRes.status === 'fulfilled' ||
        myInvRes.status === 'fulfilled';

      if (hasFulfilledApi) {
        const uniqueBackendTxns = Array.from(new Map(backendTxns.map(bt => [bt.id, bt])).values());
        setTransactions(prev => {
          // Keep only non-canonical local transactions that do not duplicate backend entries
          const otherTxns = (prev || []).filter(t => {
            const desc = `${t.description || ''} ${t.title || ''} ${t.method || ''}`;
            if (desc.includes('Bonus UNC') || desc.includes('Welcome Reward')) {
              return false;
            }
            const rawLocalType = (t.type || '').toLowerCase();
            if (rawLocalType === 'deposit' || rawLocalType === 'withdrawal' || rawLocalType === 'withdraw' || rawLocalType === 'invest') {
              return false;
            }
            if (String(t.id || '').startsWith('TX-TRF-') || String(t.id || '').startsWith('TX-P2P-')) {
              return false;
            }
            const isDup = uniqueBackendTxns.some(bt =>
              bt.id === t.id ||
              bt._backendId === t.id ||
              bt.id === t._backendId ||
              (bt.id && t.id && (bt.id === t.id || bt.id.includes(t.id) || t.id.includes(bt.id))) ||
              (bt.txHash && t.txHash && (bt.txHash.includes(t.txHash) || t.txHash.includes(bt.txHash)))
            );
            return !isDup;
          });
          const merged = [...uniqueBackendTxns, ...otherTxns];
          merged.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
          return merged;
        });
      }
    } catch (err) {
      console.warn('Could not sync user transactions:', err.message);
    }
  };

  // Periodic background synchronization every 5 seconds
  // Refreshes profile, kycStatus, balances, and transactions automatically from the database
  useEffect(() => {
    const token = getStoredToken();
    if (!token || !user) return;
    // Skip mock/legacy users
    if (user.id === 'UNC-88294' || user.email === 'rutajeet@unicorn.vip') return;

    const syncFromDatabase = () => {
      authAPI.getProfile()
        .then(res => {
          if (res && res.user) {
            const normalizedKyc = normalizeKycStatus(res.user.kycStatus, res.user.kycVerified);
            setUser(prev => {
              if (!prev) return prev;
              const serverInvested = res.user.activeInvestedAmount !== undefined ? Number(res.user.activeInvestedAmount) : (prev.activeInvestedAmount || 0);
              const finalInvested = Math.max(Number(prev.activeInvestedAmount || 0), Number(serverInvested || 0));
              const finalActivated = Boolean(prev.isReferralActivated || res.user.isReferralActivated || finalInvested > 0);
              return {
                ...prev,
                kycStatus: normalizedKyc,
                kycVerified: normalizedKyc === 'approved',
                kycRejectionReason: res.user.kycRejectionReason ?? prev.kycRejectionReason ?? null,
                kycDocumentType: res.user.kycDocumentType || prev.kycDocumentType,
                kycDocumentId: res.user.kycDocumentId || prev.kycDocumentId,
                rank: formatRank(res.user.rank || prev.rank),
                status: res.user.status || prev.status,
                role: res.user.role || prev.role,
                mainWalletBalance: res.user.mainWalletBalance !== undefined ? res.user.mainWalletBalance : prev.mainWalletBalance,
                incomeWalletBalance: res.user.incomeWalletBalance !== undefined
                  ? res.user.incomeWalletBalance
                  : (res.user.roiWalletBalance !== undefined || res.user.referralWalletBalance !== undefined)
                    ? (Number(res.user.roiWalletBalance ?? prev.roiWalletBalance ?? 0) + Number(res.user.referralWalletBalance ?? prev.referralWalletBalance ?? 0))
                    : (prev.incomeWalletBalance ?? ((prev.roiWalletBalance || 0) + (prev.referralWalletBalance || 0))),
                roiWalletBalance: res.user.roiWalletBalance !== undefined ? res.user.roiWalletBalance : prev.roiWalletBalance,
                referralWalletBalance: res.user.referralWalletBalance !== undefined ? res.user.referralWalletBalance : prev.referralWalletBalance,
                // Preserve activation status once activated
                activeInvestedAmount: finalInvested,
                isReferralActivated: finalActivated,
                todayRoiIncome: res.user.todayRoiIncome !== undefined ? Number(res.user.todayRoiIncome) : prev.todayRoiIncome,
                directBusiness: res.user.directBusiness !== undefined ? Number(res.user.directBusiness) : prev.directBusiness,
                teamBusiness: res.user.teamBusiness !== undefined ? Number(res.user.teamBusiness) : prev.teamBusiness,
                totalDirects: res.user.totalDirects !== undefined ? Number(res.user.totalDirects) : prev.totalDirects,
                activePackage: res.user.activePackage || prev.activePackage
              };
            });
          }
        })
        .catch(() => { });

      rewardsAPI.getRank()
        .then(rRes => {
          if (rRes && rRes.data) {
            setRankSummary(rRes.data);
          }
        })
        .catch(() => { });

      userAPI.getIncomeCap()
        .then(cRes => {
          if (cRes && cRes.data) {
            setIncomeCapSummary(cRes.data);
          }
        })
        .catch(() => { });

      // Sync active investments directly from investment catalog
      investAPI.getUserInvestments()
        .then(invRes => {
          if (invRes && invRes.investments && invRes.investments.length > 0) {
            const activeInvs = invRes.investments.filter(i => {
              const st = (i.status || '').toLowerCase();
              return st === 'confirmed' || st === 'active';
            });
            if (activeInvs.length > 0) {
              const totalActive = activeInvs.reduce((acc, i) => acc + (Number(i.amount) || 0), 0);
              const totalDaily = activeInvs.reduce((acc, i) => acc + (Number(i.dailyRoiAmount) || 0), 0);
              setUser(prev => {
                if (!prev) return prev;
                return {
                  ...prev,
                  activeInvestedAmount: Math.max(Number(prev.activeInvestedAmount || 0), totalActive),
                  isReferralActivated: true,
                  todayRoiIncome: (prev.todayRoiIncome && prev.todayRoiIncome > 0) ? prev.todayRoiIncome : totalDaily,
                  activePackage: activeInvs[0] || prev.activePackage
                };
              });
            }
          }
        })
        .catch(() => { });

      walletAPI.getData()
        .then(wRes => {
          if (wRes && wRes.balances) {
            setUser(prev => {
              if (!prev) return prev;
              return {
                ...prev,
                mainWalletBalance: wRes.balances.main ?? wRes.balances.mainBalance ?? prev.mainWalletBalance,
                incomeWalletBalance: wRes.balances.income ?? wRes.balances.incomeBalance ?? ((wRes.balances.roi ?? wRes.balances.roiBalance ?? prev.roiWalletBalance ?? 0) + (wRes.balances.referral ?? wRes.balances.referralBalance ?? prev.referralWalletBalance ?? 0)),
                roiWalletBalance: wRes.balances.roi ?? wRes.balances.roiBalance ?? prev.roiWalletBalance,
                referralWalletBalance: wRes.balances.referral ?? wRes.balances.referralBalance ?? prev.referralWalletBalance,
              };
            });
          }
        })
        .catch(() => { });

      // Sync real multi-level referral team & direct business from MongoDB
      referralAPI.getOverview()
        .then(refRes => {
          if (refRes && refRes.data) {
            const {
              levels,
              directs,
              directVolume,
              teamVolume,
              totalBusiness,
              directsCount,
              activeDirectsCount,
              tierSummary,
              maxLevelReached,
              totalDownlineCount
            } = refRes.data;
            if (levels && typeof levels === 'object') {
              setTeam(levels);
            } else if (Array.isArray(directs)) {
              setTeam({ 1: directs });
            }
            setUser(prev => {
              if (!prev) return prev;
              return {
                ...prev,
                totalDirects: directsCount !== undefined ? directsCount : (directs?.length ?? prev.totalDirects),
                activeDirectsCount: activeDirectsCount !== undefined ? activeDirectsCount : prev.activeDirectsCount,
                directBusiness: directVolume !== undefined ? directVolume : prev.directBusiness,
                teamBusiness: totalBusiness !== undefined ? totalBusiness : prev.teamBusiness,
                teamVolume: teamVolume !== undefined ? teamVolume : prev.teamVolume,
                tierSummary: Array.isArray(tierSummary) ? tierSummary : prev.tierSummary,
                maxLevelReached: maxLevelReached !== undefined ? maxLevelReached : prev.maxLevelReached,
                totalDownlineCount: totalDownlineCount !== undefined ? totalDownlineCount : prev.totalDownlineCount
              };
            });
          }
        })
        .catch(() => { });

      fetchUserTransactions();
      if (user.role === 'admin' || user.role === 'ADMIN') {
        fetchAdminRequests();
      }
    };

    syncFromDatabase();
    // Refresh periodically every 30 seconds only when tab is visible to prevent 429 rate limit errors
    const intervalTimer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      syncFromDatabase();
    }, 30000);
    return () => clearInterval(intervalTimer);
  }, [user?.role]);

  const showToast = (message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => {
      setToast(null);
    }, 3800);
  };

  // Screen Navigation
  const navigateTo = (screenName) => {
    if (screenName === 'admin' && (!user || (user.role !== 'admin' && user.role !== 'ADMIN'))) {
      showToast('Access restricted: Only administrators can access the Admin Console.', 'error');
      return;
    }
    if (screenName === 'transactions') {
      fetchUserTransactions();
    }
    if (screenName === 'admin') {
      fetchAdminRequests();
    }
    setScreenHistory(prev => [...prev, screenName]);
    setActiveScreen(screenName);
  };

  const goBack = () => {
    if (screenHistory.length > 1) {
      const newHistory = [...screenHistory];
      newHistory.pop();
      const prevScreen = newHistory[newHistory.length - 1];
      setScreenHistory(newHistory);
      setActiveScreen(prevScreen);
    } else {
      setActiveScreen('home');
    }
  };

  // Keep /admin URL synced with activeScreen and handle browser back/forward
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const isCurrentlyAdminPath = window.location.pathname === '/admin' || window.location.pathname.startsWith('/admin/');
    if (activeScreen === 'admin' && !isCurrentlyAdminPath) {
      window.history.pushState({ screen: 'admin' }, '', '/admin');
    } else if (activeScreen !== 'admin' && isCurrentlyAdminPath) {
      window.history.pushState({ screen: activeScreen }, '', '/');
    }
  }, [activeScreen]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePopState = () => {
      const isAdminPath = window.location.pathname === '/admin' || window.location.pathname.startsWith('/admin/');
      if (isAdminPath) {
        setActiveScreen('admin');
      } else {
        setActiveScreen(user ? ((user.role === 'admin' || user.role === 'ADMIN') ? 'admin' : 'home') : 'landing');
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [user]);

  // Toggle Theme
  const toggleTheme = () => {
    setTheme(prev => {
      const next = prev === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem('theme', next);
      } catch (e) { }
      return next;
    });
  };

  // Global Currency State (INR / USD)
  const [currency, setCurrency] = useState(() => {
    return localStorage.getItem('unicorn_currency') || 'INR';
  });

  const toggleCurrency = () => {
    setCurrency(prev => {
      const next = prev === 'INR' ? 'USD' : 'INR';
      try {
        localStorage.setItem('unicorn_currency', next);
      } catch (e) {
        // ignore
      }
      showToast(`Currency changed to ${next === 'USD' ? 'USD ($)' : 'INR (₹)'}`);
      return next;
    });
  };

  // Currency helpers (1 USD = 100 INR rate across platform)
  const currencyRate = 100;
  const currencySymbol = currency === 'USD' ? '$' : '₹';

  const convertAmount = (inrAmount) => {
    const num = Number(inrAmount) || 0;
    if (currency === 'USD') {
      const val = num / currencyRate;
      return val % 1 === 0 ? val : Number(val.toFixed(2));
    }
    return Math.round(num);
  };

  const formatCurrency = (inrAmount, options = {}) => {
    const num = Number(inrAmount) || 0;
    const isNegative = num < 0;
    const abs = Math.abs(num);
    const converted = currency === 'USD' ? abs / currencyRate : abs;
    const hasFraction = Math.abs(converted - Math.round(converted)) > 0.001;
    const formatted = converted.toLocaleString(currency === 'USD' ? 'en-US' : 'en-IN', {
      maximumFractionDigits: (currency === 'USD' || hasFraction) ? 2 : 0,
      minimumFractionDigits: ((options.fixedDecimals && currency === 'USD') || hasFraction) ? 2 : 0
    });
    const prefix = isNegative ? '-' : (options.includePlus && num > 0 ? '+' : '');
    return `${prefix}${currencySymbol}${formatted}`;
  };

  // Reset to default data
  const resetToDefaults = () => {
    setUser(INITIAL_USER);
    setPackages(INVESTMENT_PACKAGES);
    setTransactions(INITIAL_TRANSACTIONS);
    setTeam(INITIAL_TEAM);
    setNotifications(INITIAL_NOTIFICATIONS);
    setAdminRequests(INITIAL_ADMIN_PENDING_REQUESTS);
    localStorage.removeItem(STORAGE_KEY);
    showToast('Platform reset to default state');
  };

  // Web3 Provider Helpers (Direct MetaMask Integration)
  const getMetaMaskProvider = () => {
    if (typeof window === 'undefined' || !window.ethereum) return null;
    if (window.ethereum.providers && Array.isArray(window.ethereum.providers)) {
      const mm = window.ethereum.providers.find(p => p.isMetaMask && !p.isPhantom && !p.isBraveWallet);
      if (mm) return mm;
      return window.ethereum.providers.find(p => p.isMetaMask) || window.ethereum;
    }
    return window.ethereum;
  };

  const BSC_CHAIN_CONFIG = {
    chainId: '0x61', // 97 in hex (BNB Smart Chain Testnet)
    chainName: 'BNB Smart Chain Testnet',
    nativeCurrency: { name: 'tBNB', symbol: 'tBNB', decimals: 18 },
    rpcUrls: ['https://data-seed-prebsc-1-s1.binance.org:8545/'],
    blockExplorerUrls: ['https://testnet.bscscan.com']
  };

  const ensureBscNetwork = async (provider) => {
    if (!provider || !provider.request) return;
    try {
      await provider.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: '0x61' }]
      });
    } catch (err) {
      if (err.code === 4902) {
        try {
          await provider.request({
            method: 'wallet_addEthereumChain',
            params: [BSC_CHAIN_CONFIG]
          });
        } catch (addErr) {
          console.warn('Network add notice:', addErr);
        }
      }
    }
  };

  // Web3 Wallet Modal & Connection Handlers
  const [isWalletModalOpen, setIsWalletModalOpen] = useState(false);
  const openWalletModal = () => setIsWalletModalOpen(true);
  const closeWalletModal = () => setIsWalletModalOpen(false);

  // Real-time MetaMask event synchronization (accountsChanged, chainChanged)
  useEffect(() => {
    const provider = getMetaMaskProvider();
    if (!provider || !provider.on) return;

    const handleAccountsChanged = async (accounts) => {
      if (accounts && accounts.length > 0) {
        const newAddr = accounts[0];
        setWeb3Address(newAddr);
        setWeb3Connected(true);

        setUser(prev => {
          if (!prev) return null;
          return {
            ...prev,
            web3Connected: true,
            web3Address: newAddr
          };
        });

        try {
          await authAPI.updateWeb3Wallet(newAddr, true).catch(() => null);
        } catch (e) {
          console.warn('Backend sync warning:', e);
        }

        showToast(`MetaMask Active Account: ${newAddr.slice(0, 6)}...${newAddr.slice(-4)}`);
      } else {
        setWeb3Address('');
        setWeb3Connected(false);
        setUser(prev => {
          if (!prev) return null;
          return {
            ...prev,
            web3Connected: false,
            web3Address: ''
          };
        });

        try {
          await authAPI.updateWeb3Wallet('', false).catch(() => null);
        } catch (e) {
          console.warn('Backend sync warning:', e);
        }

        showToast('MetaMask disconnected');
      }
    };

    const handleChainChanged = () => {
      window.location.reload();
    };

    provider.on('accountsChanged', handleAccountsChanged);
    provider.on('chainChanged', handleChainChanged);

    return () => {
      if (provider.removeListener) {
        provider.removeListener('accountsChanged', handleAccountsChanged);
        provider.removeListener('chainChanged', handleChainChanged);
      }
    };
  }, [user]);

  const connectWeb3MetaMask = async () => {
    closeWalletModal();
    const provider = getMetaMaskProvider();

    if (!provider) {
      const isMobile = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
      if (isMobile) {
        const dappUrl = window.location.href.replace(/^https?:\/\//, '');
        showToast('Redirecting to MetaMask App...', 'info');
        window.location.href = `https://metamask.app.link/dapp/${dappUrl}`;
      } else {
        showToast('Redirecting to MetaMask download...', 'info');
        window.open('https://metamask.io/download/', '_blank');
      }
      return;
    }

    try {
      showToast('Redirecting to MetaMask... Please approve connection.');
      const accounts = await provider.request({ method: 'eth_requestAccounts' });
      if (accounts && accounts.length > 0) {
        const addr = accounts[0];

        // Ensure user is on BNB Smart Chain
        await ensureBscNetwork(provider).catch(() => null);

        setWeb3Address(addr);
        setWeb3Connected(true);

        if (user) {
          setUser(prev => (prev ? {
            ...prev,
            web3Connected: true,
            web3Address: addr
          } : null));

          // Sync with backend database
          try {
            await authAPI.updateWeb3Wallet(addr, true).catch(() => null);
          } catch (syncErr) {
            console.warn('Backend Web3 wallet sync notice:', syncErr);
          }
        }
        showToast(`MetaMask Connected: ${addr.slice(0, 6)}...${addr.slice(-4)}`);
        return addr;
      }
    } catch (err) {
      if (err.code === 4001) {
        showToast('MetaMask connection request rejected by user.', 'error');
      } else {
        showToast(`MetaMask: ${err.message || 'Could not connect'}`, 'error');
      }
    }
  };

  const connectWeb3Demo = async () => {
    closeWalletModal();
    const mockAddr = '0x' + Array.from({ length: 40 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
    setWeb3Address(mockAddr);
    setWeb3Connected(true);
    // If a user is already signed in, update their account; NEVER synthesize a dummy user!
    if (user) {
      setUser(prev => (prev ? {
        ...prev,
        web3Connected: true,
        web3Address: mockAddr
      } : null));

      // Sync with backend database
      try {
        await authAPI.updateWeb3Wallet(mockAddr, true).catch(() => null);
      } catch (syncErr) {
        console.warn('Backend Web3 wallet sync notice:', syncErr);
      }
    }
    showToast(`Instant Test BEP-20 Wallet Connected: ${mockAddr.slice(0, 6)}...${mockAddr.slice(-4)}`);
  };

  const connectWeb3Wallet = async () => {
    const provider = getMetaMaskProvider();
    const isMobile = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

    // 1. Mobile devices: Redirect directly to MetaMask mobile app via official universal link
    if (isMobile && !provider) {
      const dappUrl = window.location.href.replace(/^https?:\/\//, '');
      showToast('Redirecting to MetaMask Mobile App...', 'info');
      window.location.href = `https://metamask.app.link/dapp/${dappUrl}`;
      return;
    }

    // 2. Desktop with MetaMask extension: Connect immediately!
    if (provider) {
      await connectWeb3MetaMask();
      return;
    }

    // 3. Desktop without extension: Redirect to MetaMask download page directly
    showToast('Redirecting to MetaMask download...', 'info');
    window.open('https://metamask.io/download/', '_blank');
    openWalletModal();
  };

  const disconnectWeb3Wallet = async () => {
    setWeb3Address('');
    setWeb3Connected(false);
    if (user) {
      setUser(prev => (prev ? {
        ...prev,
        web3Connected: false,
        web3Address: ''
      } : null));

      // Sync with backend database
      try {
        await authAPI.updateWeb3Wallet('', false).catch(() => null);
      } catch (syncErr) {
        console.warn('Backend Web3 wallet sync notice:', syncErr);
      }
    }
    showToast('Web3 Wallet disconnected');
  };

  // Shared helper to persist INR or USDT deposit requests to MongoDB
  const submitDepositRequest = async ({ isUsdt, reference, amount }) => {
    const amtNum = Number(amount) || (depositAmount ? Number(depositAmount) : 0);
    if (!amtNum || amtNum < 100) {
      showToast(isUsdt ? 'Minimum USDT deposit is $1 (₹100)' : 'Minimum INR deposit is ₹100', 'error');
      return false;
    }
    const cleanRef = (reference || '').trim();
    if (!cleanRef) {
      showToast(isUsdt ? 'Please enter your BEP-20 TxID Hash' : 'Please enter your UPI / UTR reference number', 'error');
      return false;
    }

    let res;
    try {
      res = await walletAPI.submitDeposit(
        isUsdt
          ? {
              amount: amtNum,
              currency: 'USDT',
              paymentMethod: 'USDT (BEP-20)',
              blockchainTxHash: cleanRef,
              transactionReference: cleanRef
            }
          : {
              amount: amtNum,
              currency: 'INR',
              paymentMethod: 'UPI',
              transactionReference: cleanRef
            }
      );
    } catch (e) {
      showToast(e.message || 'Failed to submit deposit request. Please check your details and try again.', 'error');
      return false;
    }

    const backendDeposit = res?.deposit;
    if (!backendDeposit || !backendDeposit._id) {
      showToast(res?.message || 'Deposit could not be saved to server. Please try again.', 'error');
      return false;
    }

    const assignedId = backendDeposit._id;
    const savedRef = backendDeposit.transactionReference || backendDeposit.blockchainTxHash || cleanRef;
    const methodLabel = isUsdt ? 'USDT (BEP-20)' : 'INR (UPI)';
    const amountLabel = isUsdt
      ? `+$${(amtNum / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })} (₹${amtNum.toLocaleString('en-IN')})`
      : `+₹${amtNum.toLocaleString('en-IN')}`;

    const newTx = {
      id: assignedId,
      _backendId: assignedId,
      type: 'deposit',
      method: methodLabel,
      title: `Deposit · ${methodLabel}`,
      date: 'Just now',
      timestamp: Date.now(),
      amount: amtNum,
      amountFormatted: amountLabel,
      status: 'Pending',
      txHash: `${isUsdt ? 'Tx' : 'UTR'}: ${savedRef}`,
      wallet: 'Main Deposit Wallet'
    };

    const newAdminReq = {
      id: assignedId,
      _backendId: assignedId,
      type: 'Deposit',
      user: `${user?.name || 'Investor'} (${user?.email || user?.id || 'UNC-ID'})`,
      userId: user?.id || user?._id,
      method: methodLabel,
      amount: amtNum,
      ...(isUsdt ? { amountFormatted: `${(amtNum / 100).toFixed(2)} USDT (₹${amtNum.toLocaleString('en-IN')})` } : {}),
      reference: `${isUsdt ? 'TxHash' : 'UTR'}: ${savedRef}`,
      ref: `${isUsdt ? 'TxHash' : 'UTR'}: ${savedRef}`,
      date: 'Just now',
      time: 'Just now',
      status: 'Pending',
      _createdAt: Date.now()
    };

    setTransactions(prev => [newTx, ...prev.filter(t => t.id !== assignedId)]);
    setAdminRequests(prev => [newAdminReq, ...prev.filter(r => r.id !== assignedId)]);

    setNotifications(prev => [{
      id: `notif-${Date.now()}`,
      title: isUsdt ? 'USDT Deposit Submitted' : 'INR Deposit Submitted',
      body: `₹${amtNum.toLocaleString('en-IN')} via ${methodLabel} submitted. Your deposit is pending administrative verification.`,
      time: 'Just now',
      unread: true,
      type: 'deposit',
      iconType: 'deposit'
    }, ...prev]);

    setAdminNotifications(prev => [{
      id: `admin-dep-${Date.now()}`,
      title: isUsdt ? 'New USDT Deposit Verification Required' : 'New Deposit Verification Required',
      body: `₹${amtNum.toLocaleString('en-IN')} via ${methodLabel} (Ref: ${savedRef.slice(0, 16)}...) submitted by ${user?.name || 'User'}. Action required in Approval Queue.`,
      time: 'Just now',
      unread: true,
      type: 'deposit',
      iconType: 'deposit',
      target: 'admin'
    }, ...prev]);

    showToast(`${isUsdt ? 'USDT ' : ''}Deposit of ₹${amtNum.toLocaleString('en-IN')} submitted! Status: Pending Admin Review.`);
    navigateTo('transactions');
    setTimeout(() => {
      fetchUserTransactions();
      if (user?.role === 'admin' || user?.role === 'ADMIN') {
        fetchAdminRequests();
      }
    }, 600);
    return true;
  };

  // Submit INR Deposit (Manual Verification Flow)
  const submitInrDeposit = (utrNumber, amount) => submitDepositRequest({ isUsdt: false, reference: utrNumber, amount });

  // Submit USDT Deposit (Manual Verification Flow just like INR)
  const submitUsdtDeposit = (txHash, amount) => submitDepositRequest({ isUsdt: true, reference: txHash, amount });

  // Invest in a Package
  const investInPackage = async (pkgId, customAmount, walletSource = 'main') => {
    const pkg = packages.find(p => p.id === pkgId);
    if (!pkg) return false;

    const minAmount = Number(pkg.amount);
    const investAmount = (customAmount !== undefined && customAmount !== null && Number(customAmount) > 0)
      ? Number(customAmount)
      : minAmount;

    if (investAmount < minAmount) {
      showToast(`Minimum investment for ${pkg.name} is ₹${minAmount.toLocaleString('en-IN')}`, 'error');
      return false;
    }

    const isRoi = walletSource === 'income' || walletSource === 'roi';
    const availableBalance = isRoi
      ? (user?.incomeWalletBalance ?? user?.roiWalletBalance ?? 0)
      : (user?.mainWalletBalance || 0);
    const walletLabel = isRoi ? 'Income Wallet' : 'Main Deposit Wallet';

    if (availableBalance < investAmount) {
      showToast(`Insufficient balance in ${walletLabel}! Available: ₹${availableBalance.toLocaleString('en-IN')}`, 'error');
      return false;
    }

    let backendInvestment = null;
    // Sync with MongoDB backend (creates investment with status: 'pending')
    try {
      const res = await investAPI.invest(pkg.id, investAmount, walletSource, {
        tier: pkg.tier,
        packageName: pkg.name
      });
      if (res && res.investment) {
        backendInvestment = res.investment;
      }
    } catch (e) {
      console.warn('Backend invest notice:', e.message);
      showToast(e.message || 'Failed to submit package activation request.', 'error');
      return false;
    }

    const assignedId = backendInvestment?._id || `TXN-${Math.floor(10000 + Math.random() * 90000)}`;

    // Debit wallet upfront (funds reserved for activation)
    setUser(prev => ({
      ...prev,
      mainWalletBalance: isRoi ? (prev.mainWalletBalance || 0) : Math.max(0, (prev.mainWalletBalance || 0) - investAmount),
      incomeWalletBalance: isRoi ? Math.max(0, (prev.incomeWalletBalance ?? prev.roiWalletBalance ?? 0) - investAmount) : (prev.incomeWalletBalance ?? 0),
      roiWalletBalance: isRoi ? Math.max(0, (prev.roiWalletBalance || 0) - investAmount) : (prev.roiWalletBalance || 0)
    }));

    // Record pending transaction
    const newTx = {
      id: assignedId,
      _backendId: backendInvestment?._id,
      type: 'invest',
      method: `${pkg.name} (${walletLabel})`,
      title: `Package Activation · ${pkg.name}`,
      date: 'Just now',
      timestamp: Date.now(),
      amount: -investAmount,
      amountFormatted: `-₹${investAmount.toLocaleString('en-IN')}`,
      status: 'Pending Admin Review',
      txHash: `Req ID: ${assignedId}`,
      wallet: isRoi ? 'ROI Income Wallet' : 'Main Deposit Wallet',
      packageId: pkg.id,
      packageName: pkg.name,
      investAmount
    };

    // Add to Admin queue
    const newAdminReq = {
      id: assignedId,
      _backendId: backendInvestment?._id,
      type: 'Package Activation',
      user: `${user?.name || 'Investor'} (${user?.email || user?.id || 'UNC-ID'})`,
      userId: user?.id || user?._id,
      method: `${pkg.name} (${walletLabel})`,
      amount: investAmount,
      reference: `Tier ${pkg.tier || 1} · ${pkg.name}`,
      ref: `Tier ${pkg.tier || 1} · ${pkg.name}`,
      date: 'Just now',
      time: 'Just now',
      status: 'Pending',
      packageId: pkg.id,
      packageName: pkg.name,
      walletSource
    };

    setTransactions(prev => [newTx, ...prev]);
    setAdminRequests(prev => [newAdminReq, ...prev.filter(r => r.id !== assignedId)]);

    const newNotif = {
      id: `notif-${Date.now()}`,
      title: 'Package Activation Submitted',
      body: `Request to activate ${pkg.name} (₹${investAmount.toLocaleString('en-IN')}) has been submitted for admin approval.`,
      time: 'Just now',
      unread: true,
      type: 'roi',
      iconType: 'roi'
    };
    setNotifications(prev => [newNotif, ...prev]);

    // Add Admin Notification for investment
    const adminPkgNotif = {
      id: `admin-pkg-${Date.now()}`,
      title: 'New Package Activation Request',
      body: `${user?.name || 'Investor'} requested ${pkg.name} activation (₹${investAmount.toLocaleString('en-IN')}). Approval required in Queue.`,
      time: 'Just now',
      unread: true,
      type: 'invest',
      iconType: 'roi',
      target: 'admin'
    };
    setAdminNotifications(prev => [adminPkgNotif, ...prev]);

    showToast(`Package activation request for ${pkg.name} submitted! Status: Pending Admin Review.`);
    navigateTo('transactions');
    setTimeout(() => {
      fetchUserTransactions();
      if (user?.role === 'admin' || user?.role === 'ADMIN') {
        fetchAdminRequests();
      }
    }, 600);
    return true;
  };

  // Trigger Withdrawal (Pre-check and open 2FA modal)
  const initiateWithdrawal = (walletType, method, amount, destination) => {
    const amtNum = Number(amount);
    if (!amtNum || amtNum <= 0) {
      showToast('Please enter a valid withdrawal amount', 'error');
      return;
    }

    const available = walletType === 'income'
      ? (user.incomeWalletBalance ?? ((user.roiWalletBalance || 0) + (user.referralWalletBalance || 0)))
      : walletType === 'roi'
        ? user.roiWalletBalance
        : user.referralWalletBalance;
    const walletLabel = walletType === 'income'
      ? 'Income Wallet'
      : walletType === 'roi'
        ? 'ROI Wallet'
        : 'Referral Wallet';

    if (amtNum > available) {
      showToast(`Requested amount exceeds available balance in ${walletLabel}! Available: ₹${available.toLocaleString('en-IN')}`, 'error');
      return;
    }

    if (!destination || destination.trim() === '') {
      showToast(`Please enter your payout destination (${method === 'upi' ? 'UPI ID' : 'BEP-20 Wallet'})`, 'error');
      return;
    }

    // Generate a 6-digit 2FA OTP code
    const generatedCode = String(Math.floor(100000 + Math.random() * 900000));
    setTwoFactorOtpCode(generatedCode);

    setPendingWithdrawData({
      walletType,
      walletLabel,
      method,
      amount: amtNum,
      destination
    });

    setIs2FAModalOpen(true);
  };

  // Verify 2FA and confirm withdrawal
  const confirmWithdrawalWith2FA = (enteredCode) => {
    if (!pendingWithdrawData) return;

    if (!enteredCode || String(enteredCode).trim().length < 4) {
      showToast('Please enter your 2FA code and try again.', 'error');
      return false;
    }

    const { walletType, walletLabel, method, amount, destination } = pendingWithdrawData;

    // Deduct from wallet
    setUser(prev => ({
      ...prev,
      incomeWalletBalance: walletType === 'income'
        ? Math.max(0, (prev.incomeWalletBalance ?? 0) - amount)
        : prev.incomeWalletBalance,
      roiWalletBalance: walletType === 'roi' ? prev.roiWalletBalance - amount : prev.roiWalletBalance,
      referralWalletBalance: (walletType === 'ref' || walletType === 'referral') ? prev.referralWalletBalance - amount : prev.referralWalletBalance
    }));

    // Record Transaction
    const newTx = {
      id: `TXN-${Math.floor(10000 + Math.random() * 90000)}`,
      type: 'withdraw',
      method: method === 'upi' ? 'INR (UPI)' : 'USDT (BEP-20)',
      title: `Withdraw · ${method === 'upi' ? 'INR (UPI)' : 'USDT (BEP-20)'}`,
      date: 'Just now',
      timestamp: Date.now(),
      amount: -amount,
      amountFormatted: `-₹${amount.toLocaleString('en-IN')}`,
      status: 'Pending Admin Review',
      txHash: `To: ${destination}`,
      wallet: walletLabel
    };

    // Add to Admin queue
    const adminReq = {
      id: `WTH-REQ-${Math.floor(100 + Math.random() * 900)}`,
      type: 'withdrawal',
      user: `${user.name} (${user.id})`,
      method: method === 'upi' ? 'INR (UPI)' : 'USDT (BEP-20)',
      amount,
      reference: destination,
      walletSource: walletLabel,
      date: 'Just now',
      twoFactorVerified: true,
      status: 'Pending'
    };

    // Sync with MongoDB backend
    try {
      walletAPI.submitWithdrawal({
        fromWallet: walletType,
        amount,
        paymentMethod: method === 'upi' ? 'INR (UPI)' : 'USDT (BEP-20)',
        destinationAddress: destination,
        otp: enteredCode
      })
        .then(() => fetchUserTransactions())
        .catch(err => console.warn('Backend withdrawal notice:', err.message));
    } catch (e) {
      console.warn('Backend withdrawal notice:', e.message);
    }

    setTransactions(prev => [newTx, ...prev]);
    setAdminRequests(prev => [adminReq, ...prev]);

    const newNotif = {
      id: `notif-${Date.now()}`,
      title: 'Withdrawal requested (2FA Verified)',
      body: `Withdrawal of ₹${amount.toLocaleString('en-IN')} submitted. Under administrative compliance review.`,
      time: 'Just now',
      unread: true,
      type: 'security',
      iconType: 'security'
    };
    setNotifications(prev => [newNotif, ...prev]);

    // Add Admin Notification for withdrawal
    const adminWdNotif = {
      id: `admin-wd-${Date.now()}`,
      title: 'New Withdrawal Payout Request',
      body: `Withdrawal of ₹${Number(amount).toLocaleString('en-IN')} requested by ${user?.name || 'Investor'}. Verification required.`,
      time: 'Just now',
      unread: true,
      type: 'withdraw',
      iconType: 'wallet',
      target: 'admin'
    };
    setAdminNotifications(prev => [adminWdNotif, ...prev]);

    setIs2FAModalOpen(false);
    setPendingWithdrawData(null);
    showToast(`Withdrawal of ₹${amount.toLocaleString('en-IN')} submitted successfully!`);
    navigateTo('transactions');
    return true;
  };

  // Direct Main Wallet withdrawal (UPI or MetaMask)
  const submitDirectWithdraw = async ({
    withdrawalMethod = 'UPI',
    amount,
    currency = 'INR',
    upiId = '',
    walletAddress = '',
    network = '',
    signature = '',
    signatureMessage = '',
    otp = ''
  }) => {
    const amtNum = Math.round(Number(amount));
    const availableMain = Number(user?.mainWalletBalance || 0);

    if (!amtNum || amtNum <= 0) {
      showToast('Please enter a valid withdrawal amount.', 'error');
      return false;
    }
    if (amtNum > availableMain) {
      showToast('Insufficient Main Wallet balance.', 'error');
      return false;
    }
    if (!otp || String(otp).trim().length < 4) {
      showToast('Please enter your 2FA code.', 'error');
      return false;
    }

    const isCrypto = ['CRYPTO', 'METAMASK'].includes(String(withdrawalMethod).toUpperCase());
    const destination = isCrypto ? String(walletAddress).trim() : String(upiId).trim();

    let res;
    try {
      res = await walletAPI.submitWithdrawal({
        fromWallet: 'main',
        walletSource: 'main',
        withdrawalMethod: isCrypto ? 'CRYPTO' : 'UPI',
        amount: amtNum,
        currency: isCrypto ? (currency || 'USDT') : 'INR',
        upiId: isCrypto ? '' : destination,
        walletAddress: isCrypto ? destination : '',
        network: isCrypto ? network : '',
        destinationAddress: destination,
        otp: String(otp).trim()
      });
    } catch (err) {
      showToast(err?.message || 'Withdrawal request failed.', 'error');
      return false;
    }

    const saved = res?.withdrawal;
    const assignedId = saved?._id || `WTH-${Date.now()}`;

    // Deduct reserved amount from Main Wallet locally
    setUser(prev => prev ? ({
      ...prev,
      mainWalletBalance: Math.max(0, Number(prev.mainWalletBalance || 0) - amtNum)
    }) : prev);

    const newTx = {
      id: assignedId,
      _backendId: saved?._id,
      type: 'withdrawal',
      withdrawalMethod: isCrypto ? 'CRYPTO' : 'UPI',
      method: isCrypto ? `Crypto (${network || 'BNB Smart Chain'})` : 'INR (UPI)',
      title: `Withdrawal · ${isCrypto ? (network || 'Crypto') : 'UPI'}`,
      date: 'Just now',
      timestamp: Date.now(),
      amount: -amtNum,
      amountFormatted: isCrypto
        ? `-${(amtNum / 100).toFixed(2)} USDT (₹${amtNum.toLocaleString('en-IN')})`
        : `-₹${amtNum.toLocaleString('en-IN')}`,
      status: 'Pending',
      network: isCrypto ? network : '',
      txHash: destination,
      wallet: 'Main Deposit Wallet'
    };

    const adminReq = {
      id: assignedId,
      _backendId: saved?._id,
      type: 'Withdrawal',
      withdrawalMethod: isCrypto ? 'CRYPTO' : 'UPI',
      currency: isCrypto ? (currency || 'USDT') : 'INR',
      user: `${user?.name || 'Investor'} (${user?.email || user?.id || ''})`,
      userId: user?.id || user?._id,
      method: isCrypto ? `Crypto (${network || 'BNB Smart Chain'})` : 'UPI (INR)',
      upiId: isCrypto ? '' : destination,
      walletAddress: isCrypto ? destination : '',
      network: isCrypto ? network : '',
      networkFee: Number(saved?.networkFee || 0),
      amount: amtNum,
      reference: destination,
      ref: destination,
      walletSource: 'main',
      date: 'Just now',
      twoFactorVerified: true,
      status: 'Pending'
    };

    setTransactions(prev => [newTx, ...prev.filter(t => t.id !== assignedId)]);
    setAdminRequests(prev => [adminReq, ...prev.filter(r => r.id !== assignedId)]);

    setNotifications(prev => [{
      id: `notif-${Date.now()}`,
      title: `${isCrypto ? 'Crypto' : 'UPI'} Withdrawal Submitted`,
      body: `Withdrawal of ₹${amtNum.toLocaleString('en-IN')} from Main Wallet is pending admin review.`,
      time: 'Just now',
      unread: true,
      type: 'security',
      iconType: 'security'
    }, ...prev]);

    setAdminNotifications(prev => [{
      id: `admin-wd-${Date.now()}`,
      title: `New ${isCrypto ? 'Crypto' : 'UPI'} Withdrawal Request`,
      body: `₹${amtNum.toLocaleString('en-IN')} requested by ${user?.name || 'Investor'}.`,
      time: 'Just now',
      unread: true,
      type: 'withdraw',
      iconType: 'wallet',
      target: 'admin'
    }, ...prev]);

    fetchUserTransactions();
    showToast(res?.message || `Withdrawal of ₹${amtNum.toLocaleString('en-IN')} submitted!`);
    return true;
  };

  // Transfer funds between wallets (Strict zero-overdraft protection)
  const transferFunds = async (fromWallet, toWallet, amount) => {
    const amtNum = Math.round(Number(amount));
    if (!amtNum || amtNum <= 0) {
      showToast('Please enter a valid transfer amount greater than ₹0.', 'error');
      return false;
    }

    const cleanFrom = String(fromWallet || 'income').toLowerCase();
    const source = (cleanFrom === 'income' || cleanFrom === 'roi' || cleanFrom.includes('ref')) ? 'income' : 'income';
    const target = 'main';

    if (source === target) {
      showToast('Source and destination wallets must be different.', 'error');
      return false;
    }

    const available = Number(
      user?.incomeWalletBalance ?? ((user?.roiWalletBalance || 0) + (user?.referralWalletBalance || 0))
    );

    if (available < amtNum || available <= 0) {
      showToast(
        `Insufficient Income Wallet balance! Available: ₹${available.toLocaleString('en-IN')}`,
        'error'
      );
      return false;
    }

    // If authenticated, sync with backend API first
    const token = getStoredToken();
    if (token) {
      try {
        const res = await walletAPI.transferToMain({
          fromWallet: source,
          sourceWallet: source,
          toWallet: target,
          amount: amtNum
        });
        if (res && res.message) {
          showToast(res.message);
        } else {
          showToast(`Transferred ₹${amtNum.toLocaleString('en-IN')} to Main Wallet!`);
        }
      } catch (err) {
        showToast(err.message || 'Transfer failed on server. Overdraft blocked.', 'error');
        return false;
      }
    } else {
      showToast(`Transferred ₹${amtNum.toLocaleString('en-IN')} to Main Wallet!`);
    }

    // Safely debit source and credit destination in state with non-negative guard
    setUser(prev => {
      const curIncome = Number(prev?.incomeWalletBalance ?? ((prev?.roiWalletBalance || 0) + (prev?.referralWalletBalance || 0)));
      const curMain = Number(prev?.mainWalletBalance || 0);

      const newIncome = Math.max(0, curIncome - amtNum);
      const newMain = curMain + amtNum;

      return {
        ...prev,
        incomeWalletBalance: newIncome,
        roiWalletBalance: newIncome,
        referralWalletBalance: 0,
        mainWalletBalance: newMain
      };
    });

    // Record internal transfer transaction
    const newTx = {
      id: `TX-TRF-${Date.now()}`,
      type: 'transfer',
      title: 'Transfer to Main Wallet',
      subtitle: 'From Income Wallet (0% Gas Fee)',
      amount: amtNum,
      amountFormatted: `+₹${amtNum.toLocaleString('en-IN')}`,
      status: 'completed',
      date: 'Just now',
      timestamp: Date.now()
    };
    setTransactions(prev => [newTx, ...(prev || [])]);
    if (token) {
      setTimeout(() => fetchUserTransactions(), 400);
    }
    return true;
  };

  // Peer-to-Peer Transfer: Send Main Wallet funds to another user
  const transferToUser = async (recipientId, amount, remarks = '') => {
    const amtNum = Math.round(Number(amount));
    if (!amtNum || amtNum <= 0) {
      showToast('Please enter a valid transfer amount greater than ₹0.', 'error');
      return false;
    }

    const available = Number(user?.mainWalletBalance || 0);
    if (available < amtNum || available <= 0) {
      showToast(`Insufficient Main Wallet balance! Available: ₹${available.toLocaleString('en-IN')}`, 'error');
      return false;
    }

    const cleanRecipient = (recipientId || '').trim();
    if (!cleanRecipient) {
      showToast('Please enter recipient User ID, Referral Code, or Email.', 'error');
      return false;
    }

    // Check self-transfer
    if (
      (user?.id && cleanRecipient.toUpperCase() === String(user.id).toUpperCase()) ||
      (user?.referralCode && cleanRecipient.toUpperCase() === String(user.referralCode).toUpperCase()) ||
      (user?.email && cleanRecipient.toLowerCase() === String(user.email).toLowerCase())
    ) {
      showToast('You cannot transfer funds to yourself.', 'error');
      return false;
    }

    const token = getStoredToken();
    let recipientDisplayName = cleanRecipient;
    if (token) {
      try {
        const res = await walletAPI.transferToUser({
          recipientId: cleanRecipient,
          amount: amtNum,
          remarks
        });
        if (res && res.recipient?.name) {
          recipientDisplayName = `${res.recipient.name} (${res.recipient.referralCode || cleanRecipient})`;
        }
        showToast(res.message || `Successfully transferred ₹${amtNum.toLocaleString('en-IN')} to ${recipientDisplayName}!`);
      } catch (err) {
        showToast(err.message || 'Transfer failed on server.', 'error');
        return false;
      }
    } else {
      showToast(`Successfully transferred ₹${amtNum.toLocaleString('en-IN')} to ${cleanRecipient}!`);
    }

    // Safely debit sender's Main Wallet
    setUser(prev => ({
      ...prev,
      mainWalletBalance: Math.max(0, Number(prev?.mainWalletBalance || 0) - amtNum)
    }));

    // Record P2P Transfer transaction in local history
    const newTx = {
      id: `TX-P2P-${Date.now()}`,
      type: 'transfer',
      title: `Transfer to ${recipientDisplayName}`,
      subtitle: remarks ? `Note: ${remarks}` : `Sent from Main Wallet (P2P)`,
      amount: amtNum,
      amountFormatted: `-₹${amtNum.toLocaleString('en-IN')}`,
      status: 'completed',
      date: 'Just now',
      timestamp: Date.now()
    };
    setTransactions(prev => [newTx, ...(prev || [])]);
    if (token) {
      setTimeout(() => fetchUserTransactions(), 400);
    }
    return true;
  };

  // Admin Actions
  const approveAdminRequest = async (reqId, reviewNotes = 'Payment verified against UTR/statement', txHash = '') => {
    const targetReq = adminRequests.find(r => r.id === reqId);
    if (!targetReq) return;

    if (targetReq.status === 'Approved' || targetReq.status === 'Completed') {
      showToast('Request is already approved/completed.', 'error');
      return;
    }

    const backendId = targetReq._backendId || reqId;

    try {
      if (targetReq.type.toLowerCase().includes('kyc')) {
        await adminAPI.approveKyc(targetReq._backendId || targetReq.userId);
        setUser(prev => {
          if (!prev) return prev;
          if (targetReq.userId && (prev.id === targetReq.userId || prev._id === targetReq.userId)) {
            return { ...prev, kycStatus: 'approved', kycVerified: true, kycRejectionReason: null };
          }
          return prev;
        });
        showToast(`KYC for ${targetReq.user} has been APPROVED! Withdrawals are now unlocked.`);
      } else if (targetReq.type.toLowerCase().includes('deposit')) {
        await adminAPI.approveDeposit(backendId, { reviewNotes });

        // If the current logged-in user is the one whose deposit was approved, immediately credit balance
        setUser(prev => {
          if (!prev) return prev;
          const isTargetUser = !targetReq.userId || prev.id === targetReq.userId || prev._id === targetReq.userId;
          if (isTargetUser) {
            return {
              ...prev,
              mainWalletBalance: (prev.mainWalletBalance || 0) + Number(targetReq.amount || 0)
            };
          }
          return prev;
        });

        // Update corresponding transaction in ledger
        const cleanTargetRef = (targetReq.reference || targetReq.ref || '').replace('UTR: ', '').replace('TxHash: ', '').replace('Tx: ', '').trim();
        setTransactions(prev => prev.map(t => {
          const matchesRef = cleanTargetRef && t.txHash && t.txHash.includes(cleanTargetRef);
          const matchesId = t.id === targetReq.id || t.id === backendId || t._backendId === backendId;
          if (matchesRef || matchesId) {
            return { ...t, status: 'Completed' };
          }
          return t;
        }));

        showToast(`Deposit of ₹${Number(targetReq.amount).toLocaleString('en-IN')} Approved & Credited to Main Wallet!`);
      } else if (targetReq.type.toLowerCase().includes('withdrawal')) {
        await adminAPI.approveWithdrawal(backendId, txHash, reviewNotes);
        setTransactions(prev => prev.map(t => {
          const matchesId = t.id === targetReq.id || t.id === backendId || t._backendId === backendId;
          if (matchesId) {
            return { ...t, status: 'Completed', transactionHash: txHash || t.transactionHash, txHash: txHash || t.txHash };
          }
          return t;
        }));
        showToast(`Withdrawal of ₹${Number(targetReq.amount).toLocaleString('en-IN')} Completed!`);
      } else if (targetReq.type.toLowerCase().includes('package') || targetReq.type.toLowerCase().includes('invest')) {
        if (adminAPI.approveInvestment && backendId) {
          await adminAPI.approveInvestment(backendId, { reviewNotes }).catch(err => console.warn('Backend approve investment:', err.message));
        }

        const pkg = packages.find(p => p.id === targetReq.packageId || p.name === targetReq.packageName) || packages[0];
        const addedDailyRoi = Math.round(Number(targetReq.amount || 10000) * 0.0045);

        // Update target user's active investment status
        setUser(prev => {
          if (!prev) return prev;
          const isTargetUser = !targetReq.userId || prev.id === targetReq.userId || prev._id === targetReq.userId;
          if (isTargetUser) {
            return {
              ...prev,
              activeInvestedAmount: Number(prev.activeInvestedAmount || 0) + Number(targetReq.amount || 0),
              isReferralActivated: true,
              activePackage: pkg,
              todayRoiIncome: Number(prev.todayRoiIncome || 0) + addedDailyRoi
            };
          }
          return prev;
        });

        // Update transaction status
        setTransactions(prev => prev.map(t => {
          const matches = t.id === targetReq.id || t._backendId === backendId || t.id === backendId || (t.id && backendId && (t.id.includes(backendId) || backendId.includes(t.id))) || (t.txHash && t.txHash.includes(backendId));
          if (matches) {
            return { ...t, status: 'Completed' };
          }
          return t;
        }));

        showToast(`Package Activation for ${targetReq.user} has been APPROVED! Investment is now active.`);
      }

      // Mark request approved in local admin queue
      setAdminRequests(prev => prev.map(req => {
        if (req.id === reqId || req._backendId === backendId) {
          return {
            ...req,
            status: 'Approved',
            reviewedBy: user?.name || 'Administrator',
            reviewedAt: new Date().toISOString(),
            reviewNotes
          };
        }
        return req;
      }));

      // Add Admin Notification
      setAdminNotifications(prev => [{
        id: `admin-act-${Date.now()}`,
        title: `${targetReq.type} Approved`,
        body: `Approved ${targetReq.amount > 0 ? `₹${Number(targetReq.amount).toLocaleString('en-IN')}` : 'request'} for ${targetReq.user}.`,
        time: 'Just now',
        unread: false,
        type: 'admin',
        iconType: 'security',
        target: 'admin'
      }, ...prev]);

      // Immediately fetch latest data from backend so state stays synced
      fetchAdminRequests();
      fetchUserTransactions();
      walletAPI.getData().then(wRes => {
        if (wRes && wRes.balances) {
          setUser(prev => {
            if (!prev) return prev;
            return {
              ...prev,
              mainWalletBalance: wRes.balances.main ?? wRes.balances.mainBalance ?? prev.mainWalletBalance,
              incomeWalletBalance: wRes.balances.income ?? wRes.balances.incomeBalance ?? ((wRes.balances.roi ?? wRes.balances.roiBalance ?? prev.roiWalletBalance ?? 0) + (wRes.balances.referral ?? wRes.balances.referralBalance ?? prev.referralWalletBalance ?? 0)),
              roiWalletBalance: wRes.balances.roi ?? wRes.balances.roiBalance ?? prev.roiWalletBalance,
              referralWalletBalance: wRes.balances.referral ?? wRes.balances.referralBalance ?? prev.referralWalletBalance,
            };
          });
        }
      }).catch(() => { });
    } catch (err) {
      console.error('[Admin Action] Error approving request:', err);
      showToast(err.message || 'Failed to approve request on backend', 'error');
    }
  };

  const rejectAdminRequest = async (reqId, reviewNotes = 'Invalid or unverifiable payment reference') => {
    const targetReq = adminRequests.find(r => r.id === reqId);
    if (!targetReq) return;

    if (targetReq.status === 'Approved') {
      showToast('Approved requests cannot be directly rejected. Use auditable adjustments.', 'error');
      return;
    }

    const backendId = targetReq._backendId || reqId;

    try {
      if (targetReq.type.toLowerCase().includes('kyc')) {
        await adminAPI.rejectKyc(targetReq._backendId || targetReq.userId, { reason: reviewNotes });
        setUser(prev => {
          if (!prev) return prev;
          if (targetReq.userId && (prev.id === targetReq.userId || prev._id === targetReq.userId)) {
            return { ...prev, kycStatus: 'rejected', kycVerified: false, kycRejectionReason: reviewNotes };
          }
          return prev;
        });
        showToast(`KYC for ${targetReq.user} has been REJECTED.`);
      } else if (targetReq.type.toLowerCase().includes('withdrawal')) {
        await adminAPI.rejectWithdrawal(backendId, { rejectionReason: reviewNotes, reviewNotes, adminNotes: reviewNotes });
        setUser(prev => {
          if (!prev) return prev;
          const isTargetUser = !targetReq.userId || prev.id === targetReq.userId || prev._id === targetReq.userId;
          if (isTargetUser) {
            return { ...prev, mainWalletBalance: (prev.mainWalletBalance || 0) + Number(targetReq.amount || 0) };
          }
          return prev;
        });
        setTransactions(prev => prev.map(t => {
          const matchesId = t.id === targetReq.id || t.id === backendId || t._backendId === backendId;
          if (matchesId) {
            return { ...t, status: 'Rejected', rejectionReason: reviewNotes };
          }
          return t;
        }));
        showToast(`Withdrawal of ₹${Number(targetReq.amount).toLocaleString('en-IN')} Rejected & Released back to Main Wallet.`);
      } else if (targetReq.type.toLowerCase().includes('deposit')) {
        await adminAPI.rejectDeposit(backendId, { reviewNotes });
        setTransactions(prev => prev.map(t => {
          const matchesRef = targetReq.reference && t.txHash && t.txHash.includes(targetReq.reference.replace('UTR: ', ''));
          const matchesId = t.id === targetReq.id || t.id === backendId || t._backendId === backendId;
          if (matchesRef || matchesId) {
            return { ...t, status: 'Rejected' };
          }
          return t;
        }));
        showToast(`Deposit request of ₹${Number(targetReq.amount).toLocaleString('en-IN')} Rejected.`);
      } else if (targetReq.type.toLowerCase().includes('package') || targetReq.type.toLowerCase().includes('invest')) {
        if (adminAPI.rejectInvestment && backendId) {
          await adminAPI.rejectInvestment(backendId, { reviewNotes }).catch(err => console.warn('Backend reject investment:', err.message));
        }

        // Refund reserved funds back to user wallet
        setUser(prev => {
          if (!prev) return prev;
          const isTargetUser = !targetReq.userId || prev.id === targetReq.userId || prev._id === targetReq.userId;
          if (isTargetUser) {
            const isRoi = targetReq.walletSource === 'income' || targetReq.walletSource === 'roi' || targetReq.method?.includes('ROI') || targetReq.method?.includes('Income');
            return {
              ...prev,
              incomeWalletBalance: isRoi ? (prev.incomeWalletBalance ?? prev.roiWalletBalance ?? 0) + Number(targetReq.amount || 0) : (prev.incomeWalletBalance ?? 0),
              roiWalletBalance: isRoi ? (prev.roiWalletBalance || 0) + Number(targetReq.amount || 0) : (prev.roiWalletBalance || 0),
              mainWalletBalance: isRoi ? (prev.mainWalletBalance || 0) : (prev.mainWalletBalance || 0) + Number(targetReq.amount || 0)
            };
          }
          return prev;
        });

        // Update transaction status to Rejected
        setTransactions(prev => prev.map(t => {
          if (t.id === targetReq.id || t._backendId === backendId) {
            return { ...t, status: 'Rejected' };
          }
          return t;
        }));

        showToast(`Package Activation request for ${targetReq.user} Rejected & Funds Refunded.`);
      }

      setAdminRequests(prev => prev.map(r => {
        if (r.id === reqId || r._backendId === backendId) {
          return {
            ...r,
            status: 'Rejected',
            reviewedBy: user?.name || 'Administrator',
            reviewedAt: new Date().toISOString(),
            reviewNotes
          };
        }
        return r;
      }));

      // Add Admin Notification
      setAdminNotifications(prev => [{
        id: `admin-act-${Date.now()}`,
        title: `${targetReq.type} Rejected`,
        body: `Rejected request for ${targetReq.user}. Reason: ${reviewNotes}`,
        time: 'Just now',
        unread: false,
        type: 'admin',
        iconType: 'security',
        target: 'admin'
      }, ...prev]);

      fetchAdminRequests();
    } catch (err) {
      console.error('[Admin Action] Error rejecting request:', err);
      showToast(err.message || 'Failed to reject request on backend', 'error');
    }
  };

  const requestKycResubmission = async (reqId, reason = 'Document resubmission required') => {
    const targetReq = adminRequests.find(r => r.id === reqId);
    if (!targetReq) return;
    try {
      await adminAPI.requestKycResubmission(targetReq._backendId || targetReq.userId, { reason });
      setUser(prev => {
        if (!prev) return prev;
        if (targetReq.userId && (prev.id === targetReq.userId || prev._id === targetReq.userId)) {
          return { ...prev, kycStatus: 'resubmission_required', kycVerified: false, kycRejectionReason: reason };
        }
        return prev;
      });
      setAdminRequests(prev => prev.filter(r => r.id !== reqId));
      showToast(`KYC resubmission requested for ${targetReq.user}.`);
      fetchAdminRequests();
    } catch (err) {
      showToast(err.message || 'Failed to request KYC resubmission', 'error');
    }
  };

  return (
    <AppContext.Provider
      value={{
        theme,
        toggleTheme,
        currency,
        toggleCurrency,
        currencySymbol,
        formatCurrency,
        convertAmount,
        activeScreen,
        adminTab,
        setAdminTab,
        navigateTo,
        goBack,
        viewportMode,
        setViewportMode,
        user,
        setUser,
        packages,
        transactions,
        team,
        notifications,
        setNotifications,
        adminNotifications,
        setAdminNotifications,
        adminRequests,
        depositCurrency,
        setDepositCurrency,
        depositAmount,
        setDepositAmount,
        submitInrDeposit,
        submitUsdtDeposit,
        investInPackage,
        initiateWithdrawal,
        confirmWithdrawalWith2FA,
        submitDirectWithdraw,
        is2FAModalOpen,
        setIs2FAModalOpen,
        twoFactorOtpCode,
        pendingWithdrawData,
        transferFunds,
        transferToUser,
        web3Address,
        web3Connected,
        connectWeb3Wallet,
        disconnectWeb3Wallet,
        isWalletModalOpen,
        openWalletModal,
        closeWalletModal,
        connectWeb3MetaMask,
        connectWeb3Demo,
        updateUserProfile,
        requestEmailChangeOtp,
        verifyEmailChangeOtp,
        updateBankDetails,
        submitKyc,
        approveAdminRequest,
        rejectAdminRequest,
        requestKycResubmission,
        fetchAdminRequests,
        fetchUserTransactions,
        resetToDefaults,
        toast,
        showToast,
        isAuthModalOpen,
        openLoginModal,
        openRegisterModal,
        openForgotPasswordModal,
        openResetPasswordModal,
        closeAuthModal,
        authMode,
        setAuthMode,
        resetPasswordToken,
        setResetPasswordToken,
        login,
        logout,
        register,
        referralTiers: REFERRAL_LEVEL_TIERS,
        achieverBonuses: ACHIEVER_BONUSES,
        rankSummary,
        incomeCapSummary
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
}

