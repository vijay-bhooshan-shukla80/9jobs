import test from 'node:test';
import assert from 'node:assert/strict';
import { createDuplicateDataService } from '../lib/google-sheets/data-service.mjs';
import { loadEvidence } from '../lib/google-sheets/evidence.js';

const cell = (formattedValue, extra = {}) => ({ formattedValue, ...extra });
const header = ['Serial No', 'Position', 'Company', 'Job Link', 'Recruiter', 'Contact', 'Email', 'Message'].map((value) => cell(value));
const application = ['1', 'Forklift Driver', 'Example Co', 'https://jobs.example/apply', 'Recruiter', 'Contact', 'person@example.test', 'Applied'].map((value) => cell(value));
const orphanRow = ['', '', '', '', 'Unclassified note'].map((value) => cell(value));
const duplicateWorkbook = {
  spreadsheetId: '1KM8Jr2zjiGNRJJNorqIQHdlNc9-YMiTx_xmXZizVKvU',
  metadata: { spreadsheetId: '1KM8Jr2zjiGNRJJNorqIQHdlNc9-YMiTx_xmXZizVKvU', sheets: [
    { properties: { sheetId: 0, title: 'Client_ID_Registry', gridProperties: { rowCount: 2 } } },
    { properties: { sheetId: 1, title: 'Candidate_Index', gridProperties: { rowCount: 2 } } },
    { properties: { sheetId: 42, title: 'Alpha', gridProperties: { rowCount: 4 } } },
    { properties: { sheetId: 43, title: 'Unmapped tab', gridProperties: { rowCount: 2 } } },
  ] },
  grid: { spreadsheetId: '1KM8Jr2zjiGNRJJNorqIQHdlNc9-YMiTx_xmXZizVKvU', sheets: [
    { properties: { sheetId: 0, title: 'Client_ID_Registry' }, data: [{ startRow: 0, rowData: [
      { values: ['Candidate_Name', 'Unique_Client_ID', 'Candidate_Sheet_GID', 'Created_At'].map((value) => cell(value)) },
      { values: ['Alpha', '9J-CL-000001', '42', ''].map((value) => cell(value)) },
    ] }] },
    { properties: { sheetId: 1, title: 'Candidate_Index' }, data: [{ startRow: 0, rowData: [
      { values: [cell('Candidate (click name)'), cell('Total Jobs')] },
      { values: [cell('Alpha', { hyperlink: 'https://docs.google.com/spreadsheets/d/1KM8Jr2zjiGNRJJNorqIQHdlNc9-YMiTx_xmXZizVKvU/edit#gid=42' }), cell('1')] },
    ] }] },
  ] },
  worksheets: new Map([
    ['42', { properties: { sheetId: 42, title: 'Alpha' }, data: [{ startRow: 0, rowData: [
      { values: header }, { values: application }, { values: orphanRow },
    ] }] }],
    ['43', { properties: { sheetId: 43, title: 'Unmapped tab' }, data: [{ startRow: 0, rowData: [{ values: [cell('raw value')] }] }] }],
  ]),
};

function createClient() {
  return {
    directory: async () => ({ metadata: duplicateWorkbook.metadata, grid: duplicateWorkbook.grid }),
    worksheet: async (sheetId, title) => {
      const sheet = duplicateWorkbook.worksheets.get(String(sheetId));
      assert.equal(sheet.properties.title, title);
      return sheet;
    },
  };
}

test('missing private evidence selects explicit unverified mode instead of fabricating identity proof', async () => {
  const keys = ['ENABLE_GOOGLE_SHEETS_ADMIN', 'GOOGLE_SHEETS_DUPLICATE_DISPLAY_ONLY', 'GOOGLE_DUPLICATE_SPREADSHEET_ID', 'GOOGLE_SHEETS_ADMIN_EVIDENCE_SHA256'];
  const prior = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  process.env.ENABLE_GOOGLE_SHEETS_ADMIN = 'true';
  process.env.GOOGLE_SHEETS_DUPLICATE_DISPLAY_ONLY = 'true';
  process.env.GOOGLE_DUPLICATE_SPREADSHEET_ID = '1KM8Jr2zjiGNRJJNorqIQHdlNc9-YMiTx_xmXZizVKvU';
  process.env.GOOGLE_SHEETS_ADMIN_EVIDENCE_SHA256 = 'a'.repeat(64);
  try { assert.equal(await loadEvidence(), null); }
  finally {
    for (const key of keys) {
      if (prior[key] === undefined) delete process.env[key];
      else process.env[key] = prior[key];
    }
  }
});

test('evidence-free mode lists registered and unmapped Duplicate tabs without assigning identities', async () => {
  const service = createDuplicateDataService({ loadEvidence: async () => null, createReadOnlyClient: createClient });
  const clients = await service.getClientDirectory();
  assert.deepEqual(clients.map(({ clientId, mappingStatus }) => [clientId, mappingStatus]), [
    ['9J-CL-000001', 'observed-in-duplicate-registry'],
    ['tab:43', 'unmapped-tab'],
  ]);
});

test('every non-empty row is visible and quarantined when identity evidence is absent', async () => {
  const service = createDuplicateDataService({ loadEvidence: async () => null, createReadOnlyClient: createClient });
  const page = await service.getApplicationPage({ clientId: '9J-CL-000001', limit: 25, offset: 0, status: 'all' });
  assert.equal(page.total, 2);
  assert.equal(page.coverage.current.verifiedRecords, 0);
  assert.equal(page.coverage.current.quarantinedOccurrences, 2);
  assert.deepEqual(page.observations.map((row) => row.reasonCode), ['IDENTITY_EVIDENCE_UNAVAILABLE', 'UNCLASSIFIED_NONEMPTY_ROW']);
  assert.ok(page.observations.every((row) => row.status === 'quarantined' && row.sourceApplicationId === null));
  assert.equal(page.observations[0].fields.Position, 'Forklift Driver');
  assert.equal(page.observations[1].cells[4], 'Unclassified note');
});

test('quarantine filter and pagination operate on raw rows and refresh rereads the worksheet', async () => {
  let reads = 0;
  const client = createClient();
  const service = createDuplicateDataService({
    loadEvidence: async () => null,
    createReadOnlyClient: () => ({ ...client, worksheet: async (...args) => { reads += 1; return client.worksheet(...args); } }),
  });
  const first = await service.getApplicationPage({ clientId: '9J-CL-000001', limit: 1, offset: 0, status: 'quarantined' });
  const second = await service.getApplicationPage({ clientId: '9J-CL-000001', limit: 1, offset: 1, status: 'quarantined' });
  const refreshed = await service.getApplicationPage({ clientId: '9J-CL-000001', limit: 25, offset: 0, refresh: true });
  assert.equal(first.total, 2);
  assert.equal(second.offset, 1);
  assert.equal(refreshed.total, 2);
  assert.equal(reads, 2);
});
