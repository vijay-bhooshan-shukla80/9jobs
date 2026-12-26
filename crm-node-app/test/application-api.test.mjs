import test from 'node:test';
import assert from 'node:assert/strict';
import { createApplicationsGet } from '../lib/application-api.mjs';

const admin = { email: 'info@9jobs.co', role: 'admin' };
const page = {
  generation: 'g_test',
  total: 2,
  limit: 25,
  offset: 0,
  observations: [
    { reference: 'worksheet-row:3', status: 'verified', sourceApplicationId: 'app-1', reasonCode: null, detailCodes: [], fields: { Position: 'Cook' }, cells: ['1', 'Cook'] },
    { reference: 'worksheet-row:4', status: 'quarantined', sourceApplicationId: null, reasonCode: 'AMBIGUOUS_IDENTITY', detailCodes: ['REPEATED_CONTENT_OCCURRENCES'], fields: null, cells: ['2', 'Cook'] },
  ],
};

test('unauthenticated access is denied before any sheet read', async () => {
  let reads = 0;
  const get = createApplicationsGet({ getAdmin: async () => null, getPage: async () => { reads += 1; return page; } });
  const response = await get(new Request('https://crm.example/api/applications?clientId=9J-CL-000001'));
  assert.equal(response.status, 401);
  assert.equal(reads, 0);
});

test('authenticated Admin sees verified and quarantined rows with no-store headers', async () => {
  const get = createApplicationsGet({ getAdmin: async () => admin, getPage: async () => page });
  const response = await get(new Request('https://crm.example/api/applications?clientId=9J-CL-000001'));
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.observations.length, 2);
  assert.equal(body.observations[1].status, 'quarantined');
  assert.equal(body.observations[1].reasonCode, 'AMBIGUOUS_IDENTITY');
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
});

test('search, status, pagination and refresh parameters reach the live reader', async () => {
  const passed = [];
  const get = createApplicationsGet({
    getAdmin: async () => admin,
    getPage: async (query) => { passed.push(query); return page; },
  });
  const response = await get(new Request('https://crm.example/api/applications?clientId=9J-CL-000001&limit=25&offset=25&q=Cook&status=quarantined&refresh=1'));
  assert.equal(response.status, 200);
  assert.deepEqual(passed[0], {
    clientId: '9J-CL-000001', limit: 25, offset: 25, q: 'Cook', status: 'quarantined', generation: null, refresh: true,
  });
});

test('duplicate, oversized, and invalid filter parameters are rejected', async () => {
  const get = createApplicationsGet({ getAdmin: async () => admin });
  for (const url of [
    'https://crm.example/api/applications?clientId=9J-CL-000001&status=unknown',
    'https://crm.example/api/applications?clientId=9J-CL-000001&limit=101',
    'https://crm.example/api/applications?clientId=9J-CL-000001&refresh=true',
    'https://crm.example/api/applications?clientId=9J-CL-000001&status=all&status=verified',
    'https://crm.example/api/applications?clientId=bad',
  ]) {
    const response = await get(new Request(url));
    assert.equal(response.status, 400);
  }
});

test('client list is Admin-only and refreshes its directory on request', async () => {
  const calls = [];
  const get = createApplicationsGet({
    getAdmin: async () => admin,
    getDirectory: async (options) => { calls.push(options); return [{ clientId: '9J-CL-000001', name: 'approved' }]; },
  });
  const response = await get(new Request('https://crm.example/api/applications?view=clients&refresh=1'));
  assert.deepEqual(await response.json(), { clients: [{ clientId: '9J-CL-000001', name: 'approved' }] });
  assert.deepEqual(calls, [{ refresh: true }]);
});
