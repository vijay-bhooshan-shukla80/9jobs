import { createSign } from 'node:crypto';

export const SPREADSHEET_ID = '1KM8Jr2zjiGNRJJNorqIQHdlNc9-YMiTx_xmXZizVKvU';
export const READONLY_SCOPE = 'https://www.googleapis.com/auth/spreadsheets.readonly';
export class SheetsError extends Error {
  constructor(code, status = 503) { super(code); this.code = code; this.status = status; }
}

let cachedToken = null;
let sheetsQueue = Promise.resolve();
let nextSheetsRequestAt = 0;
function base64url(value) { return Buffer.from(value).toString('base64url'); }

async function paceSheetsRequest() {
  const pending = sheetsQueue.then(async () => {
    const wait = Math.max(0, nextSheetsRequestAt - Date.now());
    if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
    nextSheetsRequestAt = Date.now() + 1_250;
  });
  sheetsQueue = pending.catch(() => undefined);
  await pending;
}

export function signedAssertion(credentials, timestamp = Date.now()) {
  const now = Math.floor(timestamp / 1000);
  const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = base64url(JSON.stringify({
    iss: credentials.client_email,
    scope: READONLY_SCOPE,
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  }));
  const data = `${header}.${claims}`;
  const signer = createSign('RSA-SHA256');
  signer.update(data);
  signer.end();
  return `${data}.${signer.sign(credentials.private_key, 'base64url')}`;
}

async function accessToken() {
  if (cachedToken?.expiresAt > Date.now() + 60_000) return cachedToken.value;
  let credentials;
  try { credentials = JSON.parse(process.env.GOOGLE_SHEETS_SERVICE_ACCOUNT_JSON || ''); }
  catch { throw new SheetsError('SHEETS_CONFIGURATION_REQUIRED'); }
  if (credentials?.type !== 'service_account' || !credentials.client_email || !credentials.private_key) {
    throw new SheetsError('SHEETS_CONFIGURATION_REQUIRED');
  }
  let response;
  try {
    response = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(15_000),
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: signedAssertion(credentials),
      }),
    });
  } catch { throw new SheetsError('SHEETS_UNAVAILABLE'); }
  if (!response.ok) throw new SheetsError(response.status === 401 ? 'SHEETS_AUTHENTICATION_REJECTED' : 'SHEETS_UNAVAILABLE');
  let body;
  try { body = await response.json(); } catch { throw new SheetsError('SHEETS_UNAVAILABLE'); }
  if (typeof body.access_token !== 'string' || !Number.isFinite(body.expires_in)) throw new SheetsError('SHEETS_UNAVAILABLE');
  cachedToken = { value: body.access_token, expiresAt: Date.now() + body.expires_in * 1000 };
  return body.access_token;
}

async function googleGet(url) {
  let response;
  try {
    await paceSheetsRequest();
    response = await fetch(url, {
      method: 'GET',
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(20_000),
      headers: { authorization: `Bearer ${await accessToken()}` },
    });
  } catch { throw new SheetsError('SHEETS_UNAVAILABLE'); }
  if (!response.ok) {
    if (response.status === 403) throw new SheetsError('SHEETS_PERMISSION_DENIED', 403);
    if (response.status === 404) throw new SheetsError('SHEETS_RESOURCE_NOT_FOUND', 404);
    throw new SheetsError('SHEETS_UNAVAILABLE');
  }
  try { return await response.json(); } catch { throw new SheetsError('SHEETS_UNAVAILABLE'); }
}

function rangeUrl(range) {
  if (process.env.GOOGLE_DUPLICATE_SPREADSHEET_ID !== SPREADSHEET_ID) throw new SheetsError('SHEETS_CONFIGURATION_REQUIRED');
  return `https://sheets.googleapis.com/v4/spreadsheets/${SPREADSHEET_ID}?${new URLSearchParams({
    ranges: range,
    includeGridData: 'true',
    fields: 'spreadsheetId,sheets(properties(sheetId,title,gridProperties(rowCount,columnCount)),data(startRow,startColumn,rowData(values(formattedValue,userEnteredValue,hyperlink,textFormatRuns,note))))',
  })}`;
}

export function createReadOnlyClient() {
  const getMetadata = () => googleGet(`https://sheets.googleapis.com/v4/spreadsheets/${SPREADSHEET_ID}?fields=spreadsheetId,sheets.properties(sheetId,title,gridProperties(rowCount,columnCount))`);
  return {
    directory: async () => {
      const metadata = await getMetadata();
      if (metadata.spreadsheetId !== SPREADSHEET_ID || !Array.isArray(metadata.sheets)) throw new SheetsError('SHEETS_SOURCE_CHANGED', 409);
      const rootTabs = metadata.sheets.filter((sheet) => ['Client_ID_Registry', 'Candidate_Index'].includes(sheet.properties?.title));
      if (rootTabs.length !== 2) throw new SheetsError('SHEETS_SOURCE_CHANGED', 409);
      const ranges = rootTabs.map((sheet) => {
        const p = sheet.properties;
        if (!Number.isInteger(p.gridProperties?.rowCount) || p.gridProperties.rowCount > 50_000 || !Number.isInteger(p.gridProperties?.columnCount)) {
          throw new SheetsError('SHEETS_SOURCE_INVALID');
        }
        const endColumn = p.title === 'Client_ID_Registry' ? 'D' : 'B';
        return `'${p.title}'!A1:${endColumn}${Math.max(2, Math.min(10_002, p.gridProperties.rowCount))}`;
      });
      const grid = await googleGet(rangeUrl(ranges[0]) + `&ranges=${encodeURIComponent(ranges[1])}`);
      if (grid.spreadsheetId !== SPREADSHEET_ID || !Array.isArray(grid.sheets)) throw new SheetsError('SHEETS_SOURCE_CHANGED', 409);
      return { metadata, grid };
    },
    worksheet: async (sheetId, title, endColumn = 'M') => {
      if (!/^\d+$/.test(String(sheetId)) || !/^[A-Za-z]{1,2}$/.test(String(endColumn))) throw new SheetsError('SHEETS_SOURCE_INVALID');
      const metadata = await getMetadata();
      const matches = metadata.sheets?.filter((sheet) => String(sheet.properties?.sheetId) === String(sheetId) && sheet.properties?.title === title) || [];
      if (metadata.spreadsheetId !== SPREADSHEET_ID || matches.length !== 1) throw new SheetsError('SHEETS_SOURCE_CHANGED', 409);
      const p = matches[0].properties;
      if (!Number.isInteger(p.gridProperties?.rowCount) || p.gridProperties.rowCount > 50_000) throw new SheetsError('SHEETS_SOURCE_TOO_LARGE');
      const workbook = await googleGet(rangeUrl(`'${title.replace(/'/g, "''")}'!A1:${endColumn}${p.gridProperties.rowCount}`));
      const sheets = workbook.sheets?.filter((sheet) => String(sheet.properties?.sheetId) === String(sheetId) && sheet.properties?.title === title) || [];
      if (workbook.spreadsheetId !== SPREADSHEET_ID || sheets.length !== 1) throw new SheetsError('SHEETS_SOURCE_CHANGED', 409);
      return sheets[0];
    },
  };
}
