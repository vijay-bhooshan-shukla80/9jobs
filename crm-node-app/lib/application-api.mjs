import { getApplicationPage, getClientDirectory } from './google-sheets/data-service.mjs';

const headers = {
  'Cache-Control': 'private, no-store',
  Vary: 'Cookie',
  'X-Content-Type-Options': 'nosniff',
};
const reply = (body, status = 200) => Response.json(body, { status, headers });

function parseInteger(value, fallback, max) {
  if (value === null) return fallback;
  if (!/^\d{1,6}$/.test(value)) throw Object.assign(new Error('INVALID_QUERY'), { status: 400 });
  const parsed = Number(value);
  if (parsed > max) throw Object.assign(new Error('INVALID_QUERY'), { status: 400 });
  return parsed;
}

export function createApplicationsGet({ getAdmin, getDirectory = getClientDirectory, getPage = getApplicationPage }) {
  return async function applicationsGet(request) {
    try {
      const admin = await getAdmin(request);
      if (admin?.role !== 'admin' || admin?.email !== 'info@9jobs.co') return reply({ error: 'UNAUTHORIZED' }, 401);
      const url = new URL(request.url);
      const params = url.searchParams;
      const allowed = new Set(['view', 'clientId', 'limit', 'offset', 'q', 'status', 'generation', 'refresh']);
      if ([...params.keys()].some((key) => !allowed.has(key) || params.getAll(key).length !== 1)) throw Object.assign(new Error('INVALID_QUERY'), { status: 400 });
      const view = params.get('view') || 'applications';
      const refresh = params.get('refresh') === '1';
      if (params.has('refresh') && !refresh) throw Object.assign(new Error('INVALID_QUERY'), { status: 400 });
      if (view === 'clients') {
        if ([...params.keys()].some((key) => !['view', 'refresh'].includes(key))) throw Object.assign(new Error('INVALID_QUERY'), { status: 400 });
        return reply({ clients: await getDirectory({ refresh }) });
      }
      if (view !== 'applications') throw Object.assign(new Error('INVALID_QUERY'), { status: 400 });
      const limit = parseInteger(params.get('limit'), 25, 100);
      const offset = parseInteger(params.get('offset'), 0, 50_000);
      if (limit < 1 || (params.get('status') && !['all', 'verified', 'quarantined'].includes(params.get('status')))) {
        throw Object.assign(new Error('INVALID_QUERY'), { status: 400 });
      }
      const q = params.get('q') || '';
      if (q.length > 200) throw Object.assign(new Error('INVALID_QUERY'), { status: 400 });
      const body = await getPage({
        clientId: params.get('clientId') || '', limit, offset, q,
        status: params.get('status') || 'all', generation: params.get('generation'), refresh,
      });
      if (Buffer.byteLength(JSON.stringify(body)) > 3 * 1024 * 1024) return reply({ error: 'CRM_RESPONSE_TOO_LARGE' }, 503);
      return reply(body);
    } catch (error) {
      if (error.message === 'INVALID_QUERY') return reply({ error: 'INVALID_QUERY' }, 400);
      if (error.message === 'SOURCE_CHANGED' || error.code === 'SHEETS_SOURCE_CHANGED') return reply({ error: 'SHEETS_SOURCE_CHANGED' }, 409);
      if (error.code === 'SHEETS_PERMISSION_DENIED') return reply({ error: error.code }, 403);
      return reply({ error: error.code || 'CRM_DATA_UNAVAILABLE' }, error.status || 503);
    }
  };
}
