import { config } from './config.js';
import { HttpError } from './util.js';

export function resetEmailConfigured() {
  try {
    const url = new URL(config.resetAppUrl);
    return Boolean(config.resendApiKey && /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(config.resendEmailDomain) &&
      (url.protocol === 'https:' || (!config.isProd && !process.env.VERCEL && url.protocol === 'http:')) &&
      !url.username && !url.password && !url.search && !url.hash);
  } catch {
    return false;
  }
}

export async function sendResetEmail(email, token) {
  if (!resetEmailConfigured()) throw new HttpError(503, 'Password reset email is not configured.');
  const link = new URL('/reset', config.resetAppUrl);
  link.searchParams.set('token', token);
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.resendApiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: `QR Menu <no-reply@${config.resendEmailDomain}>`,
      to: [email],
      subject: 'Reset your QR Menu password',
      text: `Use this link to reset your password: ${link.href}\n\nThis link expires in 30 minutes. If you did not request a reset, you can ignore this email.`,
    }),
  });
  if (!response.ok) throw new Error(`Password reset delivery failed (HTTP ${response.status}).`);
}
