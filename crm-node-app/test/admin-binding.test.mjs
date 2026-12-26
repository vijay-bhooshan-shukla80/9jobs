import test from 'node:test';
import assert from 'node:assert/strict';
import { readBoundAdmin, CRM_STORED_ADMIN_EMAIL, CRM_LOGIN_ALIAS } from '../lib/admin-binding.mjs';
import { authenticateAdminReadOnly, issueAdminSession, verifyAdminSession } from '../lib/admin-session.mjs';

function fakeDatabase(rows, name = 'test') {
  const calls = [];
  return { databaseName: name, calls, collection(collection) {
    assert.equal(collection, 'adminusers');
    return { find(filter, options) { calls.push({ filter, options }); return { toArray: async () => rows }; } };
  } };
}

test('owner-approved stored identity resolves to the CRM alias with a read-only find', async () => {
  const database = fakeDatabase([{ email: CRM_STORED_ADMIN_EMAIL, passwordHash: 'fixture-hash', authVersion: 7 }]);
  const user = await readBoundAdmin(database, { includePasswordHash: true });
  assert.deepEqual(user, { email: CRM_LOGIN_ALIAS, passwordHash: 'fixture-hash', authVersion: 7 });
  assert.equal(database.calls[0].options.limit, 2);
  const regex = database.calls[0].filter.email.$regex;
  assert.ok(regex.test(CRM_STORED_ADMIN_EMAIL));
  assert.ok(regex.test(CRM_LOGIN_ALIAS));
  assert.equal(regex.test('prefix' + CRM_STORED_ADMIN_EMAIL), false);
});

test('session checks never request the password hash', async () => {
  const database = fakeDatabase([{ email: CRM_STORED_ADMIN_EMAIL, authVersion: 7 }]);
  assert.equal((await readBoundAdmin(database)).authVersion, 7);
  assert.equal(database.calls[0].options.projection.passwordHash, undefined);
});

test('wrong database, unrelated sole record, missing account and ambiguous identities deny access', async () => {
  await assert.rejects(readBoundAdmin(fakeDatabase([], 'other')), /CRM_AUTH_DATABASE_MISMATCH/);
  for (const rows of [[], [{ email: 'unapproved@example.test' }], [{ email: CRM_LOGIN_ALIAS }],
    [{ email: CRM_STORED_ADMIN_EMAIL }, { email: CRM_LOGIN_ALIAS }],
    [{ email: CRM_STORED_ADMIN_EMAIL, authVersion: -1 }]]) {
    assert.equal(await readBoundAdmin(fakeDatabase(rows)), null);
  }
});

test('alias login preserves stored account, uses existing hash and invalidates old authVersion sessions', async () => {
  const row = { email: CRM_STORED_ADMIN_EMAIL, passwordHash: 'fixture-hash', authVersion: 7 };
  const database = fakeDatabase([row]);
  const deps = { lookupAdmin: () => readBoundAdmin(database, { includePasswordHash: true }), comparePassword: async (plain, hash) => plain === 'fixture-password' && hash === 'fixture-hash' };
  assert.equal(await authenticateAdminReadOnly({ email: CRM_LOGIN_ALIAS, password: 'wrong' }, deps), null);
  const user = await authenticateAdminReadOnly({ email: CRM_LOGIN_ALIAS, password: 'fixture-password' }, deps);
  assert.equal(user.email, CRM_LOGIN_ALIAS);
  const secret = 'fixture-secret-abcdefghijklmnopqrstuvwxyz0123456789';
  const token = issueAdminSession(user, secret);
  assert.ok(verifyAdminSession(token, secret, 7));
  assert.equal(verifyAdminSession(token, secret, 8), null);
  assert.deepEqual(row, { email: CRM_STORED_ADMIN_EMAIL, passwordHash: 'fixture-hash', authVersion: 7 });
});
