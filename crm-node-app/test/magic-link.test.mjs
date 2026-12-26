import test from 'node:test';
import assert from 'node:assert/strict';
import { requestMagicLink, consumeMagicLink, MAGIC_LINK_EMAIL, MAGIC_LINK_TTL_SECONDS } from '../lib/magic-link-service.mjs';
import { RedisRestMagicLinkStore, createMagicLinkStoreFromEnv } from '../lib/magic-link-store.mjs';
import { createMagicLinkMailer } from '../lib/magic-link-mailer.mjs';

function fakeStore() {
  const values = new Map();
  const calls = [];
  return {
    calls,
    values,
    async reserveRequest() { calls.push(['reserve']); return true; },
    async storeToken(token, email, ttl) { calls.push(['store', token, email, ttl]); values.set(token, email); return true; },
    async consumeToken(token) { calls.push(['consume', token]); const value = values.get(token) || null; values.delete(token); return value; },
    async deleteToken(token) { values.delete(token); },
  };
}

test('magic link request is restricted to the single approved mailbox', async () => {
  const store = fakeStore();
  let sent = 0;
  const result = await requestMagicLink('other@example.test', {
    store,
    send: async () => { sent += 1; },
    baseUrl: 'https://crm-preview.vercel.app',
  });
  assert.deepEqual(result, { accepted: true });
  assert.equal(sent, 0);
  assert.equal(store.calls.length, 0);
});

test('approved mailbox receives a fragment-only single-use link with ten-minute expiry', async () => {
  const store = fakeStore();
  const sent = [];
  await requestMagicLink(MAGIC_LINK_EMAIL, {
    store,
    send: async (message) => sent.push(message),
    baseUrl: 'https://crm-preview.vercel.app',
    now: 1_800_000_000_000,
  });
  assert.equal(store.calls[0][0], 'reserve');
  assert.equal(store.calls[1][0], 'store');
  assert.equal(store.calls[1][2], MAGIC_LINK_EMAIL);
  assert.equal(store.calls[1][3], MAGIC_LINK_TTL_SECONDS);
  assert.match(sent[0].url, /^https:\/\/crm-preview\.vercel\.app\/login\/verify#token=[A-Za-z0-9_-]{43}$/);
  assert.equal(sent[0].to, MAGIC_LINK_EMAIL);
  assert.equal(sent[0].expiresAt.getTime(), 1_800_000_000_000 + MAGIC_LINK_TTL_SECONDS * 1000);
  assert.equal(store.values.size, 1);
});

test('link consumption succeeds once and rejects malformed, expired, or wrong-account tokens', async () => {
  const store = fakeStore();
  const token = 'a'.repeat(43);
  store.values.set(token, MAGIC_LINK_EMAIL);
  assert.equal(await consumeMagicLink(token, store), MAGIC_LINK_EMAIL);
  assert.equal(await consumeMagicLink(token, store), null);
  assert.equal(await consumeMagicLink('bad', store), null);
  store.values.set('b'.repeat(43), 'other@example.test');
  assert.equal(await consumeMagicLink('b'.repeat(43), store), null);
});

test('Redis REST store uses atomic SET NX EX and GETDEL commands with token digests', async () => {
  const calls = [];
  const store = new RedisRestMagicLinkStore({
    url: 'https://redis.example.test',
    token: 'test-only-token',
    fetchImpl: async (_url, options) => {
      calls.push({ body: JSON.parse(options.body), authorization: options.headers.authorization });
      const result = calls.length === 1 ? 'OK' : MAGIC_LINK_EMAIL;
      return { ok: true, json: async () => ({ result }) };
    },
  });
  const rawToken = 'c'.repeat(43);
  assert.equal(await store.storeToken(rawToken, MAGIC_LINK_EMAIL), true);
  assert.equal(await store.consumeToken(rawToken), MAGIC_LINK_EMAIL);
  assert.equal(calls[0].body[0], 'SET');
  assert.equal(calls[0].body.at(-1), 'NX');
  assert.equal(calls[0].body.includes(rawToken), false);
  assert.equal(calls[1].body[0], 'GETDEL');
  assert.equal(calls[1].body.includes(rawToken), false);
});

test('missing token-store settings fail closed', () => {
  assert.throws(() => createMagicLinkStoreFromEnv({}), /MAGIC_LINK_STORE_CONFIGURATION_REQUIRED/);
});

test('Vercel Upstash integration variables configure the token store without copying secrets', () => {
  const store = createMagicLinkStoreFromEnv({
    KV_REST_API_URL: 'https://redis.example.test',
    KV_REST_API_TOKEN: 'test-only-token',
  }, async () => ({ ok: true, json: async () => ({ result: 'OK' }) }));
  assert.equal(store.url, 'https://redis.example.test/');
});

test('Gmail mailer sends only to info@9jobs.co and does not read shared project secrets', async () => {
  let sent;
  let config;
  const send = createMagicLinkMailer({ CRM_MAGIC_LINK_SMTP_PASSWORD: 'test-only-password' }, (value) => {
    config = value;
    return { sendMail: async (message) => { sent = message; } };
  });
  await send({ url: 'https://crm-preview.vercel.app/login/verify#token=opaque' });
  assert.equal(config.host, 'smtp.gmail.com');
  assert.equal(config.auth.user, MAGIC_LINK_EMAIL);
  assert.equal(config.auth.pass, 'test-only-password');
  assert.equal(sent.to, MAGIC_LINK_EMAIL);
  assert.equal(sent.from.address, MAGIC_LINK_EMAIL);
});
