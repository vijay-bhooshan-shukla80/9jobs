import { NextResponse } from 'next/server';
import { createMagicLinkStoreFromEnv } from '../../../../../lib/magic-link-store.mjs';
import { createMagicLinkMailer } from '../../../../../lib/magic-link-mailer.mjs';
import { requestMagicLink } from '../../../../../lib/magic-link-service.mjs';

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

  try {
    const origin = request.headers.get('origin');
    const baseUrl = process.env.CRM_MAGIC_LINK_BASE_URL;
    if (origin && new URL(baseUrl).origin !== origin) return reply({ error: 'REQUEST_NOT_ALLOWED' }, 403);
    const store = createMagicLinkStoreFromEnv();
    const send = createMagicLinkMailer();
    await requestMagicLink(input?.email, {
      store,
      send,
      baseUrl,
    });
    return reply({ accepted: true, message: 'If this address is eligible, a sign-in link will arrive shortly.' }, 202);
  } catch {
    return reply({ error: 'EMAIL_SIGN_IN_UNAVAILABLE' }, 503);
  }
}
