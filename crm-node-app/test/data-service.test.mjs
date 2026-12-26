import test from 'node:test';
import assert from 'node:assert/strict';
import { createDuplicateDataService } from '../lib/google-sheets/data-service.mjs';

const directory = {
  version: 'd1',
  clients: [{ clientId: '9JOBS-CL-4555e930-a3ec-4ba8-917d-03dcc3a066df', sheetClientId: '9J-CL-000001', name: 'Approved client', sheetId: '111', declaredRecords: 2 }],
};
const observations = [
  { reference: 'worksheet-row:3', status: 'verified', sourceApplicationId: 'app-1', reasonCode: null, detailCodes: [], fields: { Position: 'Cook', Company: 'Cafe' }, cells: ['1', 'Cook', 'Cafe'] },
  { reference: 'worksheet-row:4', status: 'quarantined', sourceApplicationId: null, reasonCode: 'AMBIGUOUS_MAPPING', detailCodes: ['UNMAPPED_COLUMN_4'], fields: null, cells: ['2', 'Cook', 'Cafe', 'review'] },
];

test('sheet reader preserves every row and paginates quarantine without assigning an identity', async () => {
  let readCalls = 0;
  const service = createDuplicateDataService({
    loadEvidence: async () => ({ pinned: true }),
    createReadOnlyClient: () => ({ readOnly: true }),
    readDirectory: async () => directory,
    readWorksheetObservations: async (client, evidence, actualDirectory, clientId) => {
      assert.equal(client.readOnly, true);
      assert.equal(evidence.pinned, true);
      assert.equal(actualDirectory, directory);
      assert.equal(clientId, directory.clients[0].clientId);
      readCalls += 1;
      return { generation: 'g1', client: directory.clients[0], coverage: { current: { verifiedRecords: 1, quarantinedOccurrences: 1 } }, refreshedAt: new Date().toISOString(), observations };
    },
  });
  const publicClients = await service.getClientDirectory();
  assert.equal(publicClients[0].clientId, '9J-CL-000001');
  const result = await service.getApplicationPage({ clientId: '9J-CL-000001', status: 'quarantined', limit: 1, offset: 0, q: '' });
  assert.equal(result.total, 1);
  assert.equal(result.observations[0].status, 'quarantined');
  assert.equal(result.observations[0].sourceApplicationId, null);
  assert.equal(result.observations[0].reasonCode, 'AMBIGUOUS_MAPPING');
  assert.equal(readCalls, 1);
});

test('refresh invalidates the worksheet cache and performs a new read', async () => {
  let readCalls = 0;
  const service = createDuplicateDataService({
    loadEvidence: async () => ({}),
    createReadOnlyClient: () => ({}),
    readDirectory: async () => directory,
    readWorksheetObservations: async () => {
      readCalls += 1;
      return { generation: `g${readCalls}`, client: directory.clients[0], coverage: { current: {} }, refreshedAt: new Date().toISOString(), observations };
    },
  });
  await service.getApplicationPage({ clientId: '9J-CL-000001' });
  await service.getApplicationPage({ clientId: '9J-CL-000001' });
  assert.equal(readCalls, 1);
  const fresh = await service.getApplicationPage({ clientId: '9J-CL-000001', refresh: true });
  assert.equal(readCalls, 2);
  assert.equal(fresh.generation, 'g2');
});
