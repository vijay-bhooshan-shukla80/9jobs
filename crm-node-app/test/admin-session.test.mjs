import test from 'node:test';
import assert from 'node:assert/strict';
import { ADMIN_EMAIL, issueAdminSession, verifyAdminSession } from '../lib/admin-session.mjs';
import { getAdminFromToken } from '../lib/auth-service.mjs';

const secret = 'test-only-session-secret-long-enough-for-hmac-validation';

test('email-link session is valid without an AdminUser database lookup', async () => {
  const now = 1_800_000_000_000;
  const token = issueAdminSession({ email: ADMIN_EMAIL }, secret, now);
  assert.deepEqual(verifyAdminSession(token, secret, null, now), {
    email: ADMIN_EMAIL, role: 'admin', authVersion: 0, authMethod: 'email-link',
  });
  const claims = await getAdminFromToken(token, { secret });
  assert.equal(claims?.authMethod, 'email-link');
  assert.equal(await getAdminFromToken(token, { secret: 'short' }).catch(() => null), null);
});

test('sessions reject other emails, unsupported auth methods, tampering, and expiry', () => {
  const now = 1_800_000_000_000;
  assert.throws(() => issueAdminSession({ email: 'other@example.test' }, secret, now), /ADMIN_AUTH_REQUIRED/);
  assert.throws(() => issueAdminSession({ email: ADMIN_EMAIL }, secret, now, 'admin-user'), /ADMIN_AUTH_REQUIRED/);
  const token = issueAdminSession({ email: ADMIN_EMAIL }, secret, now);
  assert.equal(verifyAdminSession(`${token.slice(0, -1)}x`, secret, null, now), null);
  assert.equal(verifyAdminSession(token, secret, null, now + 12 * 60 * 60 * 1000 + 1000), null);
  assert.equal(verifyAdminSession(token, 'short', null, now), null);
  assert.throws(() => issueAdminSession({ email: ADMIN_EMAIL }, 'short', now), /CRM_SESSION_CONFIGURATION_REQUIRED/);
});
