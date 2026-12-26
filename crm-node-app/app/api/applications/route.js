import { createApplicationsGet } from '../../../lib/application-api.mjs';
import { requireCrmAdmin } from '../../../lib/request-auth.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export const GET = createApplicationsGet({ getAdmin: requireCrmAdmin });
