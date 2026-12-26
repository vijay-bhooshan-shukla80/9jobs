import { NextResponse } from 'next/server';
import { requireCrmAdmin } from '../../../../lib/request-auth.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET(request) {
  try {
    const admin = await requireCrmAdmin(request);
    return NextResponse.json({ authenticated: admin?.role === 'admin' }, { status: admin ? 200 : 401, headers: { 'Cache-Control': 'no-store', Vary: 'Cookie' } });
  } catch {
    return NextResponse.json({ error: 'CRM_AUTH_UNAVAILABLE' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
