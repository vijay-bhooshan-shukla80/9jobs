# 9JOBS CRM read-only application

This is an isolated Next.js Node application for the Vercel project `9jobs-crm-readonly` (`prj_kPsPF2cX8VpX4ERko9DyxT4chqpW`). It does not use the main website Vercel project. The source uses the existing Duplicate workbook ID only; the Google OAuth scope is `spreadsheets.readonly`. No Master workbook endpoint, Sheet write method, CRM-record write, or Zoho integration is present.

## Local checks

```text
npm ci
npm test
npm run build
```

The app authenticates Admins by reading only the canonical `adminusers` record's password hash and `authVersion`. MongoDB privileges are inspected at startup and accepted only when scoped to `find` on `adminusers`. Login counters, timestamps, passwords, reset tokens, and records are never updated.

## Preview gate

Four non-secret settings are already present in Preview. Before a Preview deployment, an authorized owner must securely set the service-account JSON, a newly rotated `CRM_MONGODB_READONLY_URI`, and a new `CRM_SESSION_SECRET`. The app refuses the MongoDB connection unless the effective privilege list is `find` only on the `adminusers` collection. Never use the previously exposed credential.

After secure settings are present, deploy this directory to Preview, sign in with the authorized Admin account, and verify current Duplicate rows and quarantines. Production deployment remains a separate step after Preview passes. No scheduler is part of this app.

See the names-only [Preview environment manifest](../outputs/crm-node-preview-env-manifest-20261224.md) and [field-map proposal](../outputs/crm-node-field-map-proposal-20261224.md).
