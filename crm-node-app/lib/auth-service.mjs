import { verifyAdminSession } from './admin-session.mjs';

export async function getAdminFromToken(token, { secret = process.env.CRM_SESSION_SECRET } = {}) {
  if (!token) return null;
  if (!secret || secret.length < 32) throw new Error('CRM_SESSION_CONFIGURATION_REQUIRED');
  const claims = verifyAdminSession(token, secret);
  return claims?.authMethod === 'email-link' ? claims : null;
}
