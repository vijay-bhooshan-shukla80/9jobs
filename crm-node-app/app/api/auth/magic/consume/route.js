import { NextResponse } from 'next/server';
import { SESSION_COOKIE, ADMIN_EMAIL, issueAdminSession } from '../../../../../lib/admin-session.mjs';
import { createMagicLinkStoreFromEnv } from '../../../../../lib/magic-link-store.mjs';
import { consumeMagicLink } from '../../../../../lib/magic-link-service.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function reply(body, status) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
}

export async function POST(request) {
  let input;
  try {
    const raw = await request.text();
    if (Buffer.byteLength(raw, 'utf8') > 2_048) return reply({ error: 'INVALID_REQUEST' }, 400);
    input = JSON.parse(raw);
  } catch { return reply({ error: 'INVALID_REQUEST' }, 400); }

  const secret = process.env.CRM_SESSION_SECRET;
  if (!secret || secret.length < 32) return reply({ error: 'EMAIL_SIGN_IN_UNAVAILABLE' }, 503);
  try {
    const origin = request.headers.get('origin');
    if (origin && new URL(process.env.CRM_MAGIC_LINK_BASE_URL).origin !== origin) return reply({ error: 'REQUEST_NOT_ALLOWED' }, 403);
    const email = await consumeMagicLink(input?.token, createMagicLinkStoreFromEnv());
    if (email !== ADMIN_EMAIL) return reply({ error: 'LINK_INVALID_OR_EXPIRED' }, 400);
    const token = issueAdminSession({ email, authVersion: 0 }, secret, Date.now(), 'email-link');
    const response = reply({ authenticated: true }, 200);
    response.cookies.set(SESSION_COOKIE, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      path: '/',
      maxAge: 60 * 60 * 12,
      priority: 'high',
    });
    return response;
  } catch {
    return reply({ error: 'EMAIL_SIGN_IN_UNAVAILABLE' }, 503);
  }
}
