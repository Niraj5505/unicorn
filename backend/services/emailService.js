const nodemailer = require('nodemailer');

const createTransporter = () => {
  const user = (process.env.SMTP_USER || 'dharmikthanki5050@gmail.com').trim();
  const pass = (process.env.SMTP_PASS || 'sujfiniuuqlucuah').replace(/\s+/g, '');

  return nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: {
      user,
      pass
    }
  });
};

const transporter = createTransporter();

exports.sendPasswordResetEmail = async (email, resetToken, customBaseUrl) => {
  const frontendBase = (
    customBaseUrl ||
    process.env.FRONTEND_URL ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : null) ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : null) ||
    'https://unicorn-neon-theta.vercel.app'
  ).replace(/\/+$/, '');
  const resetUrl = `${frontendBase}/reset-password?token=${resetToken}`;
  const subject = 'UNICORN Protocol — Reset Your Password';
  const text = `You recently requested to reset your UNICORN platform password.\n\nPlease visit the following link to reset your password:\n${resetUrl}\n\nVerification Token: ${resetToken}\n\nThis link is valid for 15 minutes. If you did not request a password reset, please ignore this email or contact support.`;
  
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 500px; margin: 0 auto; background: #0f111a; color: #ffffff; border-radius: 16px; padding: 32px; border: 1px solid rgba(255,255,255,0.1);">
      <div style="text-align: center; margin-bottom: 24px;">
        <div style="font-size: 40px; margin-bottom: 8px;">🦄</div>
        <h2 style="margin: 0; color: #ffffff; font-size: 22px;">Reset Your Password</h2>
        <p style="color: #8f94a8; font-size: 14px; margin-top: 6px;">UNICORN — Web3 Investment & Yield Protocol</p>
      </div>

      <p style="color: #c5c8d6; font-size: 14px; line-height: 1.6; margin-bottom: 24px;">
        We received a request to reset the password for your UNICORN account associated with <strong style="color: #ffffff;">${email}</strong>. Click the button below to choose a new password:
      </p>

      <div style="text-align: center; margin: 28px 0;">
        <a href="${resetUrl}" target="_blank" style="display: inline-block; background: linear-gradient(135deg, #a655d0 0%, #b55ca9 50%, #d854a8 100%); color: #ffffff; font-weight: 700; font-size: 15px; text-decoration: none; padding: 14px 32px; border-radius: 10px; box-shadow: 0 4px 15px rgba(181, 92, 169, 0.4);">
          Reset Password
        </a>
      </div>

      <div style="background: rgba(255, 255, 255, 0.04); border: 1px solid rgba(255, 255, 255, 0.08); border-radius: 10px; padding: 16px; margin: 20px 0; word-break: break-all;">
        <span style="font-size: 12px; color: #8f94a8; display: block; margin-bottom: 6px;">Or copy and paste this link into your browser:</span>
        <a href="${resetUrl}" style="color: #b55ca9; font-size: 13px; text-decoration: underline;">${resetUrl}</a>
      </div>

      <p style="color: #8f94a8; font-size: 12px; line-height: 1.5; margin-top: 24px; border-top: 1px solid rgba(255,255,255,0.08); padding-top: 16px;">
        ⏱ This password reset link will expire in <strong>15 minutes</strong>.<br>
        🔒 If you did not request a password reset, you can safely ignore this email. Your password will remain unchanged.
      </p>
    </div>
  `;

  return await transporter.sendMail({
    from: `"${process.env.FROM_NAME || 'UNICORN Protocol'}" <${process.env.FROM_EMAIL || 'dharmikthanki5050@gmail.com'}>`,
    to: email,
    subject,
    text,
    html
  });
};

exports.sendWithdrawalOtpEmail = async (email, otpCode) => {
  const subject = 'UNICORN Protocol — Withdrawal Verification Code (2FA)';
  const text = `Your one-time security code (2FA) for withdrawal authorization is:\n\n${otpCode}\n\nThis code will expire in 10 minutes. Never share this code with anyone.`;

  return await transporter.sendMail({
    from: `"${process.env.FROM_NAME || 'UNICORN Security'}" <${process.env.FROM_EMAIL || 'dharmikthanki5050@gmail.com'}>`,
    to: email,
    subject,
    text
  });
};

exports.sendEmailVerificationOtp = async (email, otpCode) => {
  const subject = `UNICORN Protocol — Your Email Verification Code: ${otpCode}`;
  const text = `Welcome to UNICORN Protocol!\n\nYour 6-digit email verification code is: ${otpCode}\n\nThis verification code is valid for 10 minutes. Please enter this code in the registration screen to verify your email.\n\nIf you did not request this, please ignore this email.`;
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 500px; margin: 0 auto; background: #0f111a; color: #ffffff; border-radius: 16px; padding: 32px; border: 1px solid rgba(255,255,255,0.1);">
      <div style="text-align: center; margin-bottom: 24px;">
        <div style="font-size: 40px; margin-bottom: 8px;">🦄</div>
        <h2 style="margin: 0; color: #ffffff; font-size: 22px;">Verify Your Email Address</h2>
        <p style="color: #8f94a8; font-size: 14px; margin-top: 6px;">UNICORN — Web3 Investment & Yield Protocol</p>
      </div>

      <div style="background: rgba(181, 92, 169, 0.12); border: 1px solid rgba(181, 92, 169, 0.35); border-radius: 12px; padding: 24px; text-align: center; margin: 24px 0;">
        <span style="font-size: 13px; color: #b55ca9; text-transform: uppercase; font-weight: 700; letter-spacing: 0.05em;">Your 6-Digit OTP</span>
        <div style="font-size: 38px; font-weight: 800; letter-spacing: 8px; color: #ffffff; margin-top: 8px; font-family: monospace;">${otpCode}</div>
        <span style="display: block; font-size: 12px; color: #8f94a8; margin-top: 10px;">Valid for 10 minutes. Do not share this code with anyone.</span>
      </div>

      <p style="color: #8f94a8; font-size: 13px; line-height: 1.5; margin-bottom: 0;">
        If you did not request this email verification, you can safely ignore this message.
      </p>
    </div>
  `;

  return await transporter.sendMail({
    from: `"${process.env.FROM_NAME || 'UNICORN Protocol'}" <${process.env.FROM_EMAIL || 'dharmikthanki5050@gmail.com'}>`,
    to: email,
    subject,
    text,
    html
  });
};

exports.sendEmailChangeOtp = async (newEmail, otpCode) => {
  const subject = `UNICORN Protocol — Email Change Verification Code: ${otpCode}`;
  const text = `You requested to change your UNICORN account email address to: ${newEmail}\n\nYour 6-digit confirmation code is: ${otpCode}\n\nThis verification code is valid for 10 minutes. If you did not request to change your email, please secure your account immediately.`;
  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 500px; margin: 0 auto; background: #0f111a; color: #ffffff; border-radius: 16px; padding: 32px; border: 1px solid rgba(255,255,255,0.1);">
      <div style="text-align: center; margin-bottom: 24px;">
        <div style="font-size: 40px; margin-bottom: 8px;">🦄</div>
        <h2 style="margin: 0; color: #ffffff; font-size: 22px;">Confirm Email Address Change</h2>
        <p style="color: #8f94a8; font-size: 14px; margin-top: 6px;">UNICORN — Web3 Investment & Security</p>
      </div>

      <div style="background: rgba(181, 92, 169, 0.12); border: 1px solid rgba(181, 92, 169, 0.35); border-radius: 12px; padding: 24px; text-align: center; margin: 24px 0;">
        <span style="font-size: 13px; color: #b55ca9; text-transform: uppercase; font-weight: 700; letter-spacing: 0.05em;">Your Confirmation OTP</span>
        <div style="font-size: 38px; font-weight: 800; letter-spacing: 8px; color: #ffffff; margin-top: 8px; font-family: monospace;">${otpCode}</div>
        <span style="display: block; font-size: 12px; color: #8f94a8; margin-top: 10px;">Valid for 10 minutes. Never share this code with anyone.</span>
      </div>

      <p style="color: #8f94a8; font-size: 13px; line-height: 1.5; margin-bottom: 0;">
        You received this email because an email change was requested on your UNICORN account. If you did not perform this action, please contact support immediately.
      </p>
    </div>
  `;

  return await transporter.sendMail({
    from: `"${process.env.FROM_NAME || 'UNICORN Security'}" <${process.env.FROM_EMAIL || 'dharmikthanki5050@gmail.com'}>`,
    to: newEmail,
    subject,
    text,
    html
  });
};

