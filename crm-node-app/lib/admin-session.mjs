import { createHmac, timingSafeEqual } from 'node:crypto';

export const ADMIN_EMAIL = 'info@9jobs.co';
export const SESSION_COOKIE = '9jobs_crm_admin';
export const SESSION_TTL_SECONDS = 60 * 60 * 12;

const encode = (value) => Buffer.from(value).toString('base64url');
const decode = (value) => Buffer.from(value, 'base64url').toString('utf8');

function signature(data, secret) {
  if (typeof secret !== 'string' || secret.length < 32) throw new Error('CRM_SESSION_CONFIGURATION_REQUIRED');
  return createHmac('sha256', secret).update(data).digest('base64url');
}

export function issueAdminSession({ email, authVersion }, secret, now = Date.now()) {
  if (String(email || '').trim().toLowerCase() !== ADMIN_EMAIL || !Number.isInteger(authVersion) || authVersion < 0) {
    throw new Error('ADMIN_AUTH_REQUIRED');
  }
  const header = encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = encode(JSON.stringify({
    email: ADMIN_EMAIL,
    role: 'admin',
    authVersion,
    iat: Math.floor(now / 1000),
    exp: Math.floor(now / 1000) + SESSION_TTL_SECONDS,
  }));
  const data = `${header}.${payload}`;
  return `${data}.${signature(data, secret)}`;
}

export function verifyAdminSession(token, secret, currentAuthVersion = null, now = Date.now()) {
  try {
    const [header, payload, supplied, extra] = String(token || '').split('.');
    if (!header || !payload || !supplied || extra) return null;
    const data = `${header}.${payload}`;
    const expected = signature(data, secret);
    const a = Buffer.from(expected);
    const b = Buffer.from(supplied);
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
    const parsedHeader = JSON.parse(decode(header));
    const claims = JSON.parse(decode(payload));
    if (parsedHeader.alg !== 'HS256' || parsedHeader.typ !== 'JWT') return null;
    if (claims.role !== 'admin' || claims.email !== ADMIN_EMAIL) return null;
    if (!Number.isInteger(claims.authVersion) || (currentAuthVersion !== null && claims.authVersion !== currentAuthVersion)) return null;
    if (!Number.isInteger(claims.exp) || claims.exp <= Math.floor(now / 1000)) return null;
    return { email: ADMIN_EMAIL, role: 'admin', authVersion: claims.authVersion };
  } catch {
    return null;
  }
}

// lookupAdmin must perform a projection-only MongoDB read. This helper never
// writes login counters, timestamps, reset fields, or passwords.
export async function authenticateAdminReadOnly({ email, password }, { lookupAdmin, comparePassword }) {
  const normalized = String(email || '').trim().toLowerCase();
  if (normalized !== ADMIN_EMAIL || typeof password !== 'string' || password.length < 1 || password.length > 1024) {
    return null;
  }
  const account = await lookupAdmin(ADMIN_EMAIL);
  if (!account || typeof account.passwordHash !== 'string' || !Number.isInteger(Number(account.authVersion || 0))) {
    return null;
  }
  if (!(await comparePassword(password, account.passwordHash))) return null;
  return { email: ADMIN_EMAIL, authVersion: Number(account.authVersion || 0) };
}
