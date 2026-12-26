import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import evidenceModule from './evidence.cjs';
import { SheetsError } from './client.js';

const { validateEvidence } = evidenceModule;
const MAX_EVIDENCE_BYTES = 12 * 1024 * 1024;

export async function loadEvidence() {
  if (process.env.ENABLE_GOOGLE_SHEETS_ADMIN !== 'true'
      || process.env.GOOGLE_SHEETS_DUPLICATE_DISPLAY_ONLY !== 'true'
      || process.env.GOOGLE_DUPLICATE_SPREADSHEET_ID !== '1KM8Jr2zjiGNRJJNorqIQHdlNc9-YMiTx_xmXZizVKvU'
      || !/^[a-f0-9]{64}$/.test(process.env.GOOGLE_SHEETS_ADMIN_EVIDENCE_SHA256 || '')) {
    throw new SheetsError('SHEETS_CONFIGURATION_REQUIRED');
  }
  let bytes;
  try { bytes = await readFile(path.join(process.cwd(), 'private/google-sheets/evidence.json')); }
  catch (error) {
    // A deployment without the private historical artifact can still expose
    // every live Duplicate row, but the reader must classify none as verified.
    if (error?.code === 'ENOENT') return null;
    throw new SheetsError('SHEETS_EVIDENCE_INVALID');
  }
  if (bytes.length > MAX_EVIDENCE_BYTES
      || createHash('sha256').update(bytes).digest('hex') !== process.env.GOOGLE_SHEETS_ADMIN_EVIDENCE_SHA256) {
    throw new SheetsError('SHEETS_EVIDENCE_INVALID');
  }
  try { return validateEvidence(JSON.parse(bytes.toString('utf8'))); }
  catch { throw new SheetsError('SHEETS_EVIDENCE_INVALID'); }
}
