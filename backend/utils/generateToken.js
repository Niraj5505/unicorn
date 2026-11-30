const jwt = require('jsonwebtoken');

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('JWT_SECRET environment variable is required.');
  }
  return secret;
}

function getJwtRefreshSecret() {
  const secret = process.env.JWT_REFRESH_SECRET || process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('JWT_REFRESH_SECRET or JWT_SECRET environment variable is required.');
  }
  return process.env.JWT_REFRESH_SECRET ? secret : `${secret}_refresh`;
}

const generateAccessToken = (userId, role = 'user') => {
  const secret = getJwtSecret();
  const expiresIn = process.env.JWT_EXPIRES_IN || '7d';
  return jwt.sign({ userId, role }, secret, { expiresIn });
};

const generateRefreshToken = (userId) => {
  const secret = getJwtRefreshSecret();
  const expiresIn = process.env.JWT_REFRESH_EXPIRES_IN || '30d';
  return jwt.sign({ userId }, secret, { expiresIn });
};

const generateToken = generateAccessToken;
generateToken.generateAccessToken = generateAccessToken;
generateToken.generateRefreshToken = generateRefreshToken;
generateToken.getJwtSecret = getJwtSecret;
generateToken.getJwtRefreshSecret = getJwtRefreshSecret;

module.exports = generateToken;
