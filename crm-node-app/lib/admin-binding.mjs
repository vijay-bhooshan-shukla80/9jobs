// Owner-confirmed CRM identity binding. These are account identifiers, not secrets.
export const CRM_AUTH_DATABASE = 'test';
export const CRM_LOGIN_ALIAS = 'info@9jobs.co';
export const CRM_STORED_ADMIN_EMAIL = 'vijay9jobsapplicationservices@gmail.com';

export async function readBoundAdmin(database, { includePasswordHash = false } = {}) {
  if (database.databaseName !== CRM_AUTH_DATABASE) throw new Error('CRM_AUTH_DATABASE_MISMATCH');
  const users = await database.collection('adminusers').find({
    email: { $regex: /^(?:info@9jobs\.co|vijay9jobsapplicationservices@gmail\.com)$/i },
  }, {
    projection: { _id: 0, email: 1, authVersion: 1, ...(includePasswordHash ? { passwordHash: 1 } : {}) },
    limit: 2,
    maxTimeMS: 5_000,
  }).toArray();
  if (users.length !== 1 || String(users[0].email || '').trim().toLowerCase() !== CRM_STORED_ADMIN_EMAIL) return null;
  const version = users[0].authVersion ?? 0;
  if (!Number.isSafeInteger(version) || version < 0) return null;
  return { email: CRM_LOGIN_ALIAS, authVersion: version, ...(includePasswordHash ? { passwordHash: users[0].passwordHash } : {}) };
}
