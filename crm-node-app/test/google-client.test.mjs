import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { createReadOnlyClient, READONLY_SCOPE, SPREADSHEET_ID, signedAssertion } from '../lib/google-sheets/client.js';

test('Google client exposes only Duplicate read operations and the narrow readonly scope', () => {
  const client = createReadOnlyClient();
  assert.equal(READONLY_SCOPE, 'https://www.googleapis.com/auth/spreadsheets.readonly');
  assert.equal(SPREADSHEET_ID, '1KM8Jr2zjiGNRJJNorqIQHdlNc9-YMiTx_xmXZizVKvU');
  assert.deepEqual(Object.keys(client).sort(), ['directory', 'worksheet']);
  assert.equal(client.append, undefined);
  assert.equal(client.update, undefined);
  assert.equal(client.delete, undefined);
});

test('service-account assertion requests only spreadsheets.readonly', () => {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const assertion = signedAssertion({ client_email: 'svc@example.test', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }, 1_800_000_000_000);
  const claims = JSON.parse(Buffer.from(assertion.split('.')[1], 'base64url').toString('utf8'));
  assert.equal(claims.scope, READONLY_SCOPE);
  assert.equal(claims.aud, 'https://oauth2.googleapis.com/token');
  assert.equal(claims.exp - claims.iat, 3600);
});
