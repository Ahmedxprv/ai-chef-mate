const env = require('../config/env');

const isEmailConfigured = () => Boolean(env.smtp.host);

/**
 * Sends email via SMTP when configured. In development without SMTP, the message is
 * logged to the server console instead (documented fallback) and `delivered: false` is returned.
 */
async function sendMail({ to, subject, text, html }) {
  if (!isEmailConfigured()) {
    if (!env.isTest) console.log(`\n[email:dev-fallback] To: ${to}\nSubject: ${subject}\n${text}\n`);
    return { delivered: false };
  }
  const nodemailer = require('nodemailer');
  const transporter = nodemailer.createTransport({
    host: env.smtp.host, port: env.smtp.port, secure: env.smtp.secure,
    auth: env.smtp.user ? { user: env.smtp.user, pass: env.smtp.pass } : undefined,
  });
  await transporter.sendMail({ from: env.smtp.from, to, subject, text, html });
  return { delivered: true };
}

function sendPasswordReset(user, link) {
  return sendMail({
    to: user.email,
    subject: 'Reset your AI Chef Mate password',
    text: `Hi ${user.name},\n\nUse the link below to reset your password. It expires in 30 minutes.\n\n${link}\n\nIf you didn't request this, you can ignore this email.`,
    html: `<p>Hi ${user.name},</p><p>Use the button below to reset your password. It expires in 30 minutes.</p><p><a href="${link}" style="background:#1f4d3a;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">Reset password</a></p><p>If you didn't request this, you can ignore this email.</p>`,
  });
}

module.exports = { sendMail, sendPasswordReset, isEmailConfigured };
