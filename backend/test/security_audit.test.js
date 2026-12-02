const assert = require('assert');
const http = require('http');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const { connectDB } = require('../config/database');
const app = require('../app');
const User = require('../models/User');
const Deposit = require('../models/Deposit');
const Investment = require('../models/Investment');
const EmailOtp = require('../models/EmailOtp');
const generateToken = require('../utils/generateToken');

const results = [];
function record(name, passed, detail = '') {
  results.push({ name, passed, detail });
  console.log(`${passed ? '✅ PASS' : '❌ FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
}

async function reqJson(baseUrl, path, { method = 'GET', token = null, body = null, headers = {} } = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers
    },
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, headers: res.headers, data };
}

async function runSecurityTests() {
  const tag = `sec_${Date.now()}`;
  const userIds = [];
  const depositIds = [];
  const investmentIds = [];
  let server = null;

  try {
    await connectDB();

    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}`;

    const userA = await User.create({
      name: 'Sec User A',
      email: `${tag}_a@sec.local`,
      password: 'StrongPassword123!',
      referralCode: `${tag}_A`,
      role: 'user',
      status: 'active'
    });
    const userB = await User.create({
      name: 'Sec User B',
      email: `${tag}_b@sec.local`,
      password: 'StrongPassword123!',
      referralCode: `${tag}_B`,
      role: 'user',
      status: 'active'
    });
    const adminUser = await User.create({
      name: 'Sec Admin',
      email: `${tag}_adm@sec.local`,
      password: 'StrongPassword123!',
      referralCode: `${tag}_ADM`,
      role: 'admin',
      status: 'active'
    });
    userIds.push(userA._id, userB._id, adminUser._id);

    const tokenA = generateToken(userA._id, 'user');
    const tokenB = generateToken(userB._id, 'user');
    const tokenAdmin = generateToken(adminUser._id, 'admin');

    // 1. Helmet headers & no X-Powered-By
    const healthRes = await reqJson(baseUrl, '/api/health');
    record(
      '1. Helmet security headers active & X-Powered-By removed',
      healthRes.status === 200 &&
        healthRes.headers.get('x-content-type-options') === 'nosniff' &&
        Boolean(healthRes.headers.get('content-security-policy')) &&
        !healthRes.headers.get('x-powered-by')
    );

    // 2. CORS restriction (blocks untrusted .vercel.app, allows ucfincorp.com)
    const evilCors = await reqJson(baseUrl, '/api/health', { headers: { Origin: 'https://evil-phish.vercel.app' } });
    const goodCors = await reqJson(baseUrl, '/api/health', { headers: { Origin: 'https://www.ucfincorp.com' } });
    record(
      '2. CORS blocks untrusted .vercel.app & allows www.ucfincorp.com',
      evilCors.status === 403 && goodCors.headers.get('access-control-allow-origin') === 'https://www.ucfincorp.com',
      `evil=${evilCors.status}, good=${goodCors.headers.get('access-control-allow-origin')}`
    );

    // 3. Invalid, tampered, and expired JWT rejected
    const badJwt = await reqJson(baseUrl, '/api/user/profile', { token: 'invalid.jwt.token' });
    const expiredJwt = jwt.sign({ userId: userA._id, role: 'user' }, generateToken.getJwtSecret(), { expiresIn: -10 });
    const expRes = await reqJson(baseUrl, '/api/user/profile', { token: expiredJwt });
    record('3. Invalid & expired JWT rejected with 401', badJwt.status === 401 && expRes.status === 401, `bad=${badJwt.status}, exp=${expRes.status}`);

    // 4. RBAC: standard user blocked from admin APIs
    const rbac1 = await reqJson(baseUrl, '/api/admin/users', { token: tokenA });
    const rbac2 = await reqJson(baseUrl, '/api/admin/income-cap', { token: tokenA });
    const rbacAdmin = await reqJson(baseUrl, '/api/admin/income-cap', { token: tokenAdmin });
    record('4. RBAC blocks standard user from admin routes (403) & allows admin (200)', rbac1.status === 403 && rbac2.status === 403 && rbacAdmin.status === 200);

    // 5. IDOR protection on getInvestmentById and getDepositById
    const invB = await Investment.create({ userId: userB._id, packageId: 'starter', packageName: 'Starter', tier: 1, amount: 10000, dailyRoiRate: 0.0045, dailyRoiAmount: 45, status: 'confirmed' });
    const depB = await Deposit.create({ userId: userB._id, amount: 10000, paymentMethod: 'INR (UPI)', transactionReference: `${tag}_UTR`, status: 'pending' });
    investmentIds.push(invB._id);
    depositIds.push(depB._id);

    const idorInv = await reqJson(baseUrl, `/api/invest/${invB._id}`, { token: tokenA });
    const idorDep = await reqJson(baseUrl, `/api/deposit/${depB._id}`, { token: tokenA });
    const ownInv = await reqJson(baseUrl, `/api/invest/${invB._id}`, { token: tokenB });
    const ownDep = await reqJson(baseUrl, `/api/deposit/${depB._id}`, { token: tokenB });
    record('5. IDOR blocked on getInvestmentById & getDepositById (403 for A, 200 for owner B)', idorInv.status === 403 && idorDep.status === 403 && ownInv.status === 200 && ownDep.status === 200);

    // 6. NoSQL Injection blocked
    const nosql1 = await reqJson(baseUrl, '/api/auth/login', { method: 'POST', body: { identifier: { $gt: '' }, password: 'x' } });
    const nosql2 = await reqJson(baseUrl, '/api/auth/login', { method: 'POST', body: { $where: '1==1', identifier: 'a@b.com', password: 'x' } });
    record('6. MongoDB NoSQL injection operators rejected with 400', nosql1.status === 400 && nosql2.status === 400, `s1=${nosql1.status}, s2=${nosql2.status}`);

    // 7. Demo OTP bypasses ('123456', '839214') completely rejected + hashed OTP single-use & attempt limit
    const wDemo = await reqJson(baseUrl, '/api/withdrawal/verify-2fa', { method: 'POST', token: tokenA, body: { otp: '123456' } });
    const wDemo2 = await reqJson(baseUrl, '/api/withdrawal/verify-2fa', { method: 'POST', token: tokenA, body: { otp: '839214' } });
    const eDemo = await reqJson(baseUrl, '/api/user/email/verify-otp', { method: 'POST', token: tokenA, body: { newEmail: `${tag}_new@sec.local`, otp: '123456' } });
    record('7a. Demo OTPs 123456 and 839214 rejected', [400, 403].includes(wDemo.status) && [400, 403].includes(wDemo2.status) && eDemo.status === 400);

    // Real hashed OTP test: create hashed OTP, test brute-force lockout & single-use
    const realOtp = '749201';
    const otpEmail = `${tag}_otp@sec.local`;
    await EmailOtp.create({
      email: otpEmail,
      otp: crypto.createHash('sha256').update(realOtp).digest('hex'),
      attempts: 0,
      expiresAt: new Date(Date.now() + 600000)
    });
    const okVerify = await reqJson(baseUrl, '/api/auth/verify-email-otp', { method: 'POST', body: { email: otpEmail, otp: realOtp } });
    const reuseVerify = await reqJson(baseUrl, '/api/auth/verify-email-otp', { method: 'POST', body: { email: otpEmail, otp: realOtp } });
    record('7b. Hashed OTP verifies once and rejects reuse', okVerify.status === 200 && reuseVerify.status === 400);

    // Brute-force attempt limit on EmailOtp
    const bfEmail = `${tag}_bf@sec.local`;
    await EmailOtp.create({
      email: bfEmail,
      otp: crypto.createHash('sha256').update('654321').digest('hex'),
      attempts: 0,
      expiresAt: new Date(Date.now() + 600000)
    });
    for (let i = 0; i < 5; i += 1) {
      await reqJson(baseUrl, '/api/auth/verify-email-otp', { method: 'POST', body: { email: bfEmail, otp: '000000' } });
    }
    const lockedRes = await reqJson(baseUrl, '/api/auth/verify-email-otp', { method: 'POST', body: { email: bfEmail, otp: '654321' } });
    record('7c. OTP brute-force locked after 5 invalid attempts (429)', lockedRes.status === 429, `status=${lockedRes.status}`);

    // 8. Production env var validation (getJwtSecret throws if JWT_SECRET unset)
    const savedJwt = process.env.JWT_SECRET;
    delete process.env.JWT_SECRET;
    let threwMissing = false;
    try {
      generateToken.getJwtSecret();
    } catch (_) {
      threwMissing = true;
    }
    process.env.JWT_SECRET = savedJwt;
    record('8. Missing JWT_SECRET fails safely without hardcoded fallback', threwMissing);

    // 9. Rate limiter headers active on API (when NODE_ENV !== 'test')
    const rlRes = await reqJson(baseUrl, '/api/health');
    record('9. RateLimit headers configured and returned on /api/*', Boolean(rlRes.headers.get('ratelimit-limit')));

    const passedCount = results.filter(r => r.passed).length;
    const failedCount = results.filter(r => !r.passed).length;
    console.log(`\nSECURITY SUITE SUMMARY: Total=${results.length}, Passed=${passedCount}, Failed=${failedCount}`);
    if (failedCount > 0) process.exitCode = 1;
  } finally {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (userIds.length > 0) {
      await Promise.all([
        Investment.deleteMany({ _id: { $in: investmentIds } }),
        Deposit.deleteMany({ _id: { $in: depositIds } }),
        EmailOtp.deleteMany({ email: new RegExp(`^${tag}`) }),
        User.deleteMany({ _id: { $in: userIds } })
      ]);
    }
    await mongoose.disconnect();
  }
}

runSecurityTests().catch((err) => {
  console.error('❌ Security test suite crashed:', err);
  process.exit(1);
});
