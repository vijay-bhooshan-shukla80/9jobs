import { createHash } from 'node:crypto';

const TOKEN_TTL_SECONDS = 10 * 60;
const REQUEST_COOLDOWN_SECONDS = 60;
const TOKEN_PREFIX = '9jobs-crm:magic:token:';
const COOLDOWN_EMAIL_KEY = '9jobs-crm:magic:cooldown:info';

function digest(value) {
  return createHash('sha256').update(String(value)).digest('hex');
}

export class RedisRestMagicLinkStore {
  constructor({ url, token, fetchImpl = globalThis.fetch }) {
    if (!url || !token || typeof fetchImpl !== 'function') throw new Error('MAGIC_LINK_STORE_CONFIGURATION_REQUIRED');
    let parsed;
    try { parsed = new URL(url); } catch { throw new Error('MAGIC_LINK_STORE_CONFIGURATION_REQUIRED'); }
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.hash) {
      throw new Error('MAGIC_LINK_STORE_CONFIGURATION_REQUIRED');
    }
    this.url = parsed.toString();
    this.token = token;
    this.fetchImpl = fetchImpl;
  }

  async command(parts) {
    try {
      const response = await this.fetchImpl(this.url, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${this.token}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify(parts),
        cache: 'no-store',
      });
      if (!response.ok) throw new Error('MAGIC_LINK_STORE_UNAVAILABLE');
      const result = await response.json();
      if (result?.error) throw new Error('MAGIC_LINK_STORE_UNAVAILABLE');
      return result?.result ?? null;
    } catch {
      throw new Error('MAGIC_LINK_STORE_UNAVAILABLE');
    }
  }

  async reserveRequest() {
    return (await this.command(['SET', COOLDOWN_EMAIL_KEY, '1', 'EX', REQUEST_COOLDOWN_SECONDS, 'NX'])) === 'OK';
  }

  async storeToken(token, email) {
    const key = `${TOKEN_PREFIX}${digest(token)}`;
    return (await this.command(['SET', key, email, 'EX', TOKEN_TTL_SECONDS, 'NX'])) === 'OK';
  }

  async consumeToken(token) {
    const key = `${TOKEN_PREFIX}${digest(token)}`;
    return this.command(['GETDEL', key]);
  }

  async deleteToken(token) {
    const key = `${TOKEN_PREFIX}${digest(token)}`;
    await this.command(['DEL', key]);
  }
}

export function createMagicLinkStoreFromEnv(env = process.env, fetchImpl = globalThis.fetch) {
  return new RedisRestMagicLinkStore({
    // Reuse the Upstash integration variables already provisioned by Vercel.
    // CRM-specific names remain supported for isolated Preview configuration.
    url: env.CRM_MAGIC_LINK_REST_URL || env.KV_REST_API_URL,
    token: env.CRM_MAGIC_LINK_REST_TOKEN || env.KV_REST_API_TOKEN,
    fetchImpl,
  });
}

export const magicLinkStorePolicy = Object.freeze({
  tokenTtlSeconds: TOKEN_TTL_SECONDS,
  requestCooldownSeconds: REQUEST_COOLDOWN_SECONDS,
  consumeCommand: 'GETDEL',
});
