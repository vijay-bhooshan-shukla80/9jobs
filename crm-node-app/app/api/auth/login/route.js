import { NextResponse } from 'next/server';
import { SESSION_COOKIE } from '../../../../lib/admin-session.mjs';
import { loginAdmin } from '../../../../lib/auth-service.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const attempts = new Map();
const WINDOW_MS = 15 * 60_000;
const LIMIT = 10;

function rateLimited(request) {
  const key = (request.headers.get('x-forwarded-for') || 'unknown').split(',')[0].trim().slice(0, 80);
  const now = Date.now();
  if (attempts.size > 10_000) {
    for (const [ip, value] of attempts) if (now - value.start > WINDOW_MS) attempts.delete(ip);
  }
  const previous = attempts.get(key);
  if (!previous || now - previous.start > WINDOW_MS) {
    attempts.set(key, { start: now, count: 1 });
    return false;
  }
  previous.count += 1;
  return previous.count > LIMIT;
}

export async function POST(request) {
  if (rateLimited(request)) return NextResponse.json({ error: 'SIGN_IN_UNAVAILABLE' }, { status: 429, headers: { 'Retry-After': '900', 'Cache-Control': 'no-store' } });
  const secret = process.env.CRM_SESSION_SECRET;
  if (!secret || secret.length < 32) return NextResponse.json({ error: 'CRM_AUTH_CONFIGURATION_REQUIRED' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  const length = Number(request.headers.get('content-length') || 0);
  if (length > 8_192) return NextResponse.json({ error: 'INVALID_REQUEST' }, { status: 400 });
  let input;
  try {
    const raw = await request.text();
    if (Buffer.byteLength(raw, 'utf8') > 8_192) return NextResponse.json({ error: 'INVALID_REQUEST' }, { status: 400 });
    input = JSON.parse(raw);
  } catch { return NextResponse.json({ error: 'INVALID_REQUEST' }, { status: 400 }); }
  const email = typeof input?.email === 'string' ? input.email : '';
  const password = typeof input?.password === 'string' ? input.password : '';
  if (password.length < 1 || password.length > 1_024) return NextResponse.json({ error: 'INVALID_CREDENTIALS' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
  try {
    const token = await loginAdmin(email, password);
    if (!token) return NextResponse.json({ error: 'INVALID_CREDENTIALS' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
    const response = NextResponse.json({ authenticated: true }, { headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
    response.cookies.set(SESSION_COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict', path: '/', maxAge: 43_200, priority: 'high' });
    return response;
  } catch {
    return NextResponse.json({ error: 'SIGN_IN_UNAVAILABLE' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
