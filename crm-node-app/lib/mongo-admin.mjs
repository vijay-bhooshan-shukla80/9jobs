import { MongoClient } from 'mongodb';
import { assertAdminUsersFindOnly } from './mongo-privileges.mjs';
import { readBoundAdmin, CRM_LOGIN_ALIAS } from './admin-binding.mjs';

let clientPromise;
let readonlyVerified = false;

function mongoClient() {
  const uri = process.env.CRM_MONGODB_READONLY_URI;
  if (!uri) throw new Error('CRM_MONGODB_CONFIGURATION_REQUIRED');
  if (!clientPromise) {
    const client = new MongoClient(uri, {
      appName: '9jobs-crm-readonly',
      serverSelectionTimeoutMS: 8_000,
      connectTimeoutMS: 8_000,
      maxPoolSize: 4,
      readPreference: 'primaryPreferred',
    });
    clientPromise = client.connect().then(async (connected) => {
      const database = connected.db();
      const result = await database.command({ connectionStatus: 1, showPrivileges: true });
      assertAdminUsersFindOnly(result?.authInfo?.authenticatedUserPrivileges);
      readonlyVerified = true;
      return connected;
    }).catch((error) => {
      clientPromise = null;
      throw error;
    });
  }
  return clientPromise;
}

export async function readCanonicalAdmin() {
  const connected = await mongoClient();
  return readBoundAdmin(connected.db(), { includePasswordHash: true });
}

export async function readAdminAuthVersion(email) {
  if (String(email || '').trim().toLowerCase() !== CRM_LOGIN_ALIAS) return null;
  const connected = await mongoClient();
  const user = await readBoundAdmin(connected.db());
  return user?.authVersion ?? null;
}

export function mongoReadonlyVerified() { return readonlyVerified; }
