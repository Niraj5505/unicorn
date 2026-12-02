const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { errorHandler } = require('./middleware/errorMiddleware');
const ApiError = require('./utils/ApiError');

// Import Route Handlers
const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const packageRoutes = require('./routes/packageRoutes');
const investmentRoutes = require('./routes/investmentRoutes');
const walletRoutes = require('./routes/walletRoutes');
const depositRoutes = require('./routes/depositRoutes');
const withdrawalRoutes = require('./routes/withdrawalRoutes');
const referralRoutes = require('./routes/referralRoutes');
const rewardRoutes = require('./routes/rewardRoutes');
const transactionRoutes = require('./routes/transactionRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');
const adminRoutes = require('./routes/adminRoutes');
const cronRoutes = require('./routes/cronRoutes');

const app = express();
const isProd = process.env.NODE_ENV === 'production';

// Trust reverse proxies (Vite dev proxy, Vercel, Nginx, cloud load balancers)
app.set('trust proxy', 1);

// 0. Enforce HTTPS in production (when behind reverse proxy)
app.use((req, res, next) => {
  if (isProd && req.headers['x-forwarded-proto'] === 'http') {
    const host = String(req.headers.host || '');
    if (host && !host.startsWith('localhost') && !host.startsWith('127.0.0.1')) {
      return res.redirect(301, `https://${host}${req.originalUrl}`);
    }
  }
  next();
});

// 1. Security Headers (Helmet + compatible CSP)
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'", 'https://www.googletagmanager.com'],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
      imgSrc: ["'self'", 'data:', 'blob:', 'https://api.qrserver.com'],
      connectSrc: [
        "'self'",
        'https://ucfincorp.com',
        'https://www.ucfincorp.com',
        'https://unicorn-neon-theta.vercel.app',
        'https://api.qrserver.com',
        'https://www.google-analytics.com'
      ],
      objectSrc: ["'none'"],
      frameAncestors: ["'none'"]
    }
  }
}));

// 2. Strict CORS Configuration (Explicitly approved origins only)
const envOrigins = String(process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map(s => s.trim())
  .filter(Boolean);

const allowedOrigins = new Set([
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'https://ucfincorp.com',
  'https://www.ucfincorp.com',
  'https://unicorn-neon-theta.vercel.app',
  process.env.FRONTEND_URL,
  ...envOrigins
].filter(Boolean));

app.use(cors({
  origin: function (origin, callback) {
    // Allow requests with no origin (same-origin SSR, curl, server-to-server)
    if (!origin) return callback(null, true);
    if (allowedOrigins.has(origin)) return callback(null, true);
    return callback(new ApiError(403, 'CORS: origin not allowed'));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));

// 3. Rate Limiters (Global + Strict Auth/OTP/Withdrawal Limits)
const isTestEnv = () => process.env.NODE_ENV === 'test';

const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: isProd ? 300 : 5000,
  skip: isTestEnv,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many requests from this IP, please try again after 15 minutes.'
  }
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: isProd ? 15 : 200,
  skip: isTestEnv,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many authentication or OTP attempts. Please wait 15 minutes before trying again.'
  }
});

const withdrawalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: isProd ? 20 : 200,
  skip: isTestEnv,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many withdrawal requests. Please try again after 15 minutes.'
  }
});

app.use('/api', globalLimiter);
app.use([
  '/api/auth/login', '/auth/login',
  '/api/auth/register', '/auth/register',
  '/api/auth/send-email-otp', '/auth/send-email-otp',
  '/api/auth/verify-email-otp', '/auth/verify-email-otp',
  '/api/auth/forgot-password', '/auth/forgot-password',
  '/api/auth/reset-password', '/auth/reset-password',
  '/api/user/email/request-otp', '/user/email/request-otp',
  '/api/user/email/verify-otp', '/user/email/verify-otp'
], authLimiter);

app.use([
  '/api/withdrawal', '/withdrawal',
  '/api/withdrawals', '/withdrawals',
  '/api/wallet/withdraw', '/wallet/withdraw',
  '/api/wallet/withdraw/request-2fa', '/wallet/withdraw/request-2fa'
], withdrawalLimiter);

// 4. Body Parser (Restricted payload size)
app.use(express.json({ limit: '10kb' }));
app.use(express.urlencoded({ extended: true, limit: '10kb' }));

// 4.1 MongoDB NoSQL Injection Sanitization (rejects $ operators and dotted keys)
function hasProhibitedMongoOperator(val) {
  if (!val || typeof val !== 'object') return false;
  if (Array.isArray(val)) {
    return val.some(item => hasProhibitedMongoOperator(item));
  }
  for (const key of Object.keys(val)) {
    if (key.startsWith('$') || key.includes('.')) {
      return true;
    }
    if (hasProhibitedMongoOperator(val[key])) {
      return true;
    }
  }
  return false;
}

app.use((req, res, next) => {
  if (
    hasProhibitedMongoOperator(req.body) ||
    hasProhibitedMongoOperator(req.query) ||
    hasProhibitedMongoOperator(req.params)
  ) {
    return next(new ApiError(400, 'Invalid request payload: prohibited query operator detected.'));
  }
  next();
});

// 5. Health Check Endpoint
app.get(['/api/health', '/health'], (req, res) => {
  res.json({
    status: 'online',
    protocol: 'UNICORN Web3 Protocol',
    network: 'BNB Smart Chain (BEP-20)',
    version: '1.0.0',
    timestamp: new Date().toISOString()
  });
});

// 5.1 Ensure Database is connected before executing any API endpoint
app.use(async (req, res, next) => {
  if (req.path === '/api/health' || req.path === '/health') return next();
  try {
    const { connectDB } = require('./config/database');
    await connectDB();
    next();
  } catch (err) {
    console.error('[DB Middleware Error]:', err.message);
    res.status(503).json({
      success: false,
      message: isProd ? 'Service temporarily unavailable.' : ('Database connection error: ' + err.message)
    });
  }
});

// 6. Mount API Routes
app.use(['/api/auth', '/auth'], authRoutes);
app.use(['/api/users', '/users'], userRoutes);
app.use(['/api/user', '/user'], userRoutes);
app.use(['/api/packages', '/packages'], packageRoutes);
app.use(['/api/investments', '/investments'], investmentRoutes);
app.use(['/api/invest', '/invest'], investmentRoutes);
app.use(['/api/wallet', '/wallet'], walletRoutes);
app.use(['/api/wallets', '/wallets'], walletRoutes);
app.use(['/api/deposit', '/deposit'], depositRoutes);
app.use(['/api/deposits', '/deposits'], depositRoutes);
app.use(['/api/withdrawal', '/withdrawal'], withdrawalRoutes);
app.use(['/api/withdrawals', '/withdrawals'], withdrawalRoutes);
app.use(['/api/referrals', '/referrals'], referralRoutes);
app.use(['/api/referral', '/referral'], referralRoutes);
app.use(['/api/rewards', '/rewards'], rewardRoutes);
app.use(['/api/transactions', '/transactions'], transactionRoutes);
app.use(['/api/dashboard', '/dashboard'], dashboardRoutes);
app.use(['/api/admin', '/admin'], adminRoutes);
app.use(['/api/cron', '/cron'], cronRoutes);

// 7. Handle Unmatched Routes
app.use((req, res, next) => {
  next(new ApiError(404, `API route not found: ${req.method} ${req.originalUrl}`));
});

// 8. Global Error Handler
app.use(errorHandler);

module.exports = app;
