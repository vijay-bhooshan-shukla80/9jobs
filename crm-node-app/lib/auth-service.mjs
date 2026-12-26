import bcrypt from 'bcryptjs';
import { authenticateAdminReadOnly, issueAdminSession, verifyAdminSession } from './admin-session.mjs';
import { readAdminAuthVersion, readCanonicalAdmin } from './mongo-admin.mjs';

function sessionSecret() {
  const secret = process.env.CRM_SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error('CRM_SESSION_CONFIGURATION_REQUIRED');
  return secret;
}

export async function loginAdmin(email, password) {
  const user = await authenticateAdminReadOnly({ email, password }, {
    lookupAdmin: async () => readCanonicalAdmin(),
    comparePassword: (plain, hash) => bcrypt.compare(plain, hash),
  });
  if (!user) return null;
  return issueAdminSession(user, sessionSecret());
}

export async function getAdminFromToken(token) {
  if (!token) return null;
  const secret = sessionSecret();
  const claims = verifyAdminSession(token, secret);
  if (!claims) return null;
  // Password changes invalidate CRM sessions through a read-only query.
  const currentVersion = await readAdminAuthVersion(claims.email);
  return currentVersion === claims.authVersion ? claims : null;
}
