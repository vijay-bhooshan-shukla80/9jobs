export function assertAdminUsersFindOnly(privileges) {
  if (!Array.isArray(privileges) || privileges.length === 0) throw new Error('CRM_MONGODB_READONLY_ROLE_UNVERIFIED');
  for (const item of privileges) {
    const resource = item?.resource;
    if (resource?.collection !== 'adminusers' || !resource?.db || !Array.isArray(item.actions) || item.actions.length === 0) {
      throw new Error('CRM_MONGODB_SCOPE_TOO_BROAD');
    }
    if (item.actions.some((action) => action !== 'find')) throw new Error('CRM_MONGODB_WRITE_PRIVILEGE_PRESENT');
  }
  return true;
}
