import test from 'node:test';
import assert from 'node:assert/strict';
import { mapHeaderRow, resolveHeaders } from '../lib/google-sheets/header-mapping.js';

const cells = (...formattedValue) => formattedValue.map((value) => ({ formattedValue: value }));

test('approved header aliases map to canonical fields without inventing identity', () => {
  const schema = resolveHeaders(cells('Serial No', 'Job Title', 'Company Name', 'Application Link', 'Email Address', 'Source Application ID'));
  const mapped = mapHeaderRow(cells('7', 'Cook', 'Cafe', 'https://jobs.example/1', 'a@example.test', 'src-1'), schema);
  assert.deepEqual(mapped.fields, {
    'Serial No': '7', Position: 'Cook', Company: 'Cafe', 'Job Link': 'https://jobs.example/1', Email: 'a@example.test', 'Source Application ID': 'src-1', 'Applied Date': '',
  });
  assert.equal(mapped.fields.clientId, undefined);
});

test('missing, duplicate, and populated unmapped headers remain ambiguous', () => {
  assert.equal(resolveHeaders(cells('Position', 'Other')), null);
  const duplicate = resolveHeaders(cells('Position', 'Job Title', 'Company'));
  const mapped = mapHeaderRow(cells('Cook', 'Chef', 'Cafe'), duplicate);
  assert.equal(mapped.fields, null);
  assert.ok(mapped.issues.includes('DUPLICATE_Position'));
  const unmapped = resolveHeaders(cells('Position', 'Company', 'Internal Note'));
  assert.ok(mapHeaderRow(cells('Cook', 'Cafe', 'review needed'), unmapped).issues.includes('UNMAPPED_COLUMN_3'));
});
