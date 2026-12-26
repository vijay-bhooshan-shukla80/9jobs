# 9JOBS CRM read-only application

This is an isolated Next.js Node application for the Vercel project `9jobs-crm-readonly` (`prj_kPsPF2cX8VpX4ERko9DyxT4chqpW`). It does not use the main website Vercel project. The source uses the existing Duplicate workbook ID only; the Google OAuth scope is `spreadsheets.readonly`. No Master workbook endpoint, Sheet write method, CRM-record write, or Zoho integration is present.

## Local checks

```text
npm ci
npm test
npm run build
```

The CRM uses short-lived, single-use email sign-in links sent only to `info@9jobs.co`. Sign-in does not require an AdminUser password or MongoDB access. Link digests are stored with atomic Redis `SET NX EX`; consumption uses atomic `GETDEL` in a Redis-compatible REST store. CRM session cookies are signed with `CRM_SESSION_SECRET`.

## Passwordless Preview settings

The existing four non-secret Google display settings and `CRM_SESSION_SECRET` remain as configured. Before deploying this passwordless flow, an authorized owner must set these Preview-only settings:

- `CRM_MAGIC_LINK_BASE_URL` — stable branch Preview URL for `codex/crm-preview-no-private-evidence`.
- `KV_REST_API_URL` and `KV_REST_API_TOKEN` — provided by the Vercel Upstash integration. Optional `CRM_MAGIC_LINK_REST_URL` and `CRM_MAGIC_LINK_REST_TOKEN` override these for an isolated store.
- `CRM_MAGIC_LINK_SMTP_PASSWORD` — dedicated Gmail app password for `info@9jobs.co`; do not copy the main website’s credential.

The token store must support atomic `SET NX EX` and `GETDEL`. Tokens expire after ten minutes and are hashed before storage; no login tokens are written to MongoDB. A one-minute request cooldown is also stored in Redis.

After these secure settings are present, deploy Preview and verify email delivery, one-time expiry, Admin access, and live Duplicate display. Production deployment remains a separate step; no scheduler is part of this app.

See the names-only [Preview environment manifest](../outputs/crm-node-preview-env-manifest-20261224.md) and [field-map proposal](../outputs/crm-node-field-map-proposal-20261224.md).
