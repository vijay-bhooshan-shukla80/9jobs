import { createReadOnlyClient, SheetsError } from './client.js';
import { loadEvidence } from './evidence.js';
import { observationPage } from './observation-page.mjs';
import { readDirectory, readWorksheetObservations, readUnverifiedDirectory, readUnverifiedWorksheetObservations } from './worksheet.js';

const CACHE_MS = 60_000;

export function createDuplicateDataService(dependencies = {}) {
  const load = dependencies.loadEvidence || loadEvidence;
  const createClient = dependencies.createReadOnlyClient || createReadOnlyClient;
  const readDir = dependencies.readDirectory || readDirectory;
  const readObservations = dependencies.readWorksheetObservations || readWorksheetObservations;
  const now = dependencies.now || Date.now;
  let directoryEntry;
  let directoryPending;
  const worksheetCache = new Map();

  async function currentDirectory(refresh = false) {
    if (refresh) { directoryEntry = null; worksheetCache.clear(); }
    if (directoryEntry?.expiresAt > now()) return directoryEntry.value;
    if (directoryPending) return directoryPending;
    directoryPending = (async () => {
      const evidence = await load();
      const client = createClient();
      const directory = evidence ? await readDir(client, evidence) : await (dependencies.readUnverifiedDirectory || readUnverifiedDirectory)(client);
      const value = { evidence, directory };
      directoryEntry = { value, expiresAt: now() + CACHE_MS };
      return value;
    })().finally(() => { directoryPending = null; });
    return directoryPending;
  }

  return {
    async getClientDirectory({ refresh = false } = {}) {
      const { evidence, directory } = await currentDirectory(refresh);
      return directory.clients.map(({ clientId, sheetClientId, name, declaredRecords, mappingStatus }) => ({
        clientId: evidence ? sheetClientId : (clientId || sheetClientId), sheetClientId, name, declaredRecords, mappingStatus,
      }));
    },
    async getApplicationPage(query = {}) {
      const { clientId, refresh = false, ...options } = query;
      if (typeof clientId !== 'string' || !(/^(?:9J-CL-\d{6}|tab:\d+)$/.test(clientId))) throw new SheetsError('INVALID_QUERY', 400);
      const { evidence, directory } = await currentDirectory(refresh);
      const owner = directory.clients.find((client) => client.clientId === clientId || client.sheetClientId === clientId);
      if (!owner) throw new SheetsError('INVALID_QUERY', 400);
      const key = `${directory.version}:${owner.sheetId}`;
      let snapshot = worksheetCache.get(key);
      if (refresh || !snapshot || snapshot.expiresAt <= now()) {
        const data = evidence
          ? await readObservations(createClient(), evidence, directory, owner.clientId)
          : await (dependencies.readUnverifiedWorksheetObservations || readUnverifiedWorksheetObservations)(createClient(), directory, owner.clientId);
        snapshot = { data, expiresAt: now() + CACHE_MS };
        worksheetCache.set(key, snapshot);
        while (worksheetCache.size > 12) worksheetCache.delete(worksheetCache.keys().next().value);
      }
      return observationPage(snapshot.data, options);
    },
    clear() {
      directoryEntry = null;
      directoryPending = null;
      worksheetCache.clear();
    },
  };
}

const defaultService = createDuplicateDataService();
export const getClientDirectory = (options) => defaultService.getClientDirectory(options);
export const getApplicationPage = (query) => defaultService.getApplicationPage(query);
export const clearReadCacheForTests = () => defaultService.clear();
