import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ADMIN_EMAIL,
  authenticateAdminReadOnly,
  issueAdminSession,
  verifyAdminSession,
} from '../lib/admin-session.mjs';
import { assertAdminUsersFindOnly } from '../lib/mongo-privileges.mjs';

const secret = 'test-only-session-secret-long-enough-for-hmac-validation';

test('admin login reads only the canonical AdminUser and returns versioned session claims', async () => {
  const calls = [];
  const account = await authenticateAdminReadOnly(
    { email: ADMIN_EMAIL, password: 'test-password' },
    {
      lookupAdmin: async (email) => { calls.push(email); return { passwordHash: 'hash', authVersion: 3 }; },
      comparePassword: async (plain, hash) => plain === 'test-password' && hash === 'hash',
    },
  );
  assert.deepEqual(calls, [ADMIN_EMAIL]);
  assert.deepEqual(account, { email: ADMIN_EMAIL, authVersion: 3 });
});

test('non-admin and invalid passwords fail without calling Mongo lookup', async () => {
  let lookups = 0;
  const deps = {
    lookupAdmin: async () => { lookups += 1; return { passwordHash: 'hash', authVersion: 1 }; },
    comparePassword: async () => false,
  };
  assert.equal(await authenticateAdminReadOnly({ email: 'other@example.com', password: 'x' }, deps), null);
  assert.equal(await authenticateAdminReadOnly({ email: ADMIN_EMAIL, password: 'x' }, deps), null);
  assert.equal(lookups, 1);
});

test('issued session requires matching read-only authVersion and expires', () => {
  const now = 1_800_000_000_000;
  const token = issueAdminSession({ email: ADMIN_EMAIL, authVersion: 4 }, secret, now);
  assert.deepEqual(verifyAdminSession(token, secret, 4, now), {
    email: ADMIN_EMAIL, role: 'admin', authVersion: 4,
  });
  assert.equal(verifyAdminSession(token, secret, 5, now), null);
  assert.equal(verifyAdminSession(token, secret, 4, now + 12 * 60 * 60 * 1000 + 1000), null);
});

test('tampered sessions and weak secrets are rejected', () => {
  const token = issueAdminSession({ email: ADMIN_EMAIL, authVersion: 0 }, secret, 1_800_000_000_000);
  assert.equal(verifyAdminSession(`${token.slice(0, -1)}x`, secret, 0, 1_800_000_000_000), null);
  assert.equal(verifyAdminSession(token, 'short', 0, 1_800_000_000_000), null);
  assert.throws(() => issueAdminSession({ email: ADMIN_EMAIL, authVersion: 0 }, 'short'), /CRM_SESSION_CONFIGURATION_REQUIRED/);
});

test('MongoDB access is accepted only for find on the AdminUser collection', () => {
  assert.equal(assertAdminUsersFindOnly([
    { resource: { db: '9jobs', collection: 'adminusers' }, actions: ['find'] },
  ]), true);
  assert.throws(() => assertAdminUsersFindOnly([
    { resource: { db: '9jobs', collection: 'adminusers' }, actions: ['find', 'update'] },
  ]), /CRM_MONGODB_WRITE_PRIVILEGE_PRESENT/);
  assert.throws(() => assertAdminUsersFindOnly([
    { resource: { db: '9jobs', collection: '' }, actions: ['find'] },
  ]), /CRM_MONGODB_SCOPE_TOO_BROAD/);
});
