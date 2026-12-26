import { createHash, randomBytes } from 'node:crypto';

export const MAGIC_LINK_EMAIL = 'info@9jobs.co';
export const MAGIC_LINK_TTL_SECONDS = 10 * 60;

export function createMagicLinkToken() {
  const token = randomBytes(32).toString('base64url');
  return { token, digest: createHash('sha256').update(token).digest('hex') };
}

function validatedBaseUrl(value) {
  let url;
  try { url = new URL(value); } catch { throw new Error('MAGIC_LINK_BASE_URL_REQUIRED'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || url.pathname !== '/') {
    throw new Error('MAGIC_LINK_BASE_URL_REQUIRED');
  }
  return url.origin;
}

export async function requestMagicLink(email, { store, send, baseUrl, now = Date.now() }) {
  const normalized = String(email || '').trim().toLowerCase();
  if (normalized !== MAGIC_LINK_EMAIL) return { accepted: true };
  if (!store || typeof store.reserveRequest !== 'function' || typeof store.storeToken !== 'function' || typeof store.deleteToken !== 'function') {
    throw new Error('MAGIC_LINK_STORE_CONFIGURATION_REQUIRED');
  }
  if (typeof send !== 'function') throw new Error('MAGIC_LINK_EMAIL_CONFIGURATION_REQUIRED');
  const origin = validatedBaseUrl(baseUrl);
  if (!(await store.reserveRequest())) return { accepted: true };

  const { token } = createMagicLinkToken();
  const stored = await store.storeToken(token, MAGIC_LINK_EMAIL, MAGIC_LINK_TTL_SECONDS);
  if (!stored) throw new Error('MAGIC_LINK_STORE_UNAVAILABLE');
  const url = `${origin}/login/verify#token=${encodeURIComponent(token)}`;
  try {
    await send({ url, to: MAGIC_LINK_EMAIL, expiresAt: new Date(now + MAGIC_LINK_TTL_SECONDS * 1000) });
  } catch {
    try { await store.deleteToken(token); } catch { /* The key expires automatically. */ }
    throw new Error('MAGIC_LINK_EMAIL_UNAVAILABLE');
  }
  return { accepted: true };
}

export async function consumeMagicLink(token, store) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{40,50}$/.test(token)) return null;
  if (!store || typeof store.consumeToken !== 'function') throw new Error('MAGIC_LINK_STORE_CONFIGURATION_REQUIRED');
  const email = await store.consumeToken(token);
  return String(email || '').trim().toLowerCase() === MAGIC_LINK_EMAIL ? MAGIC_LINK_EMAIL : null;
}
