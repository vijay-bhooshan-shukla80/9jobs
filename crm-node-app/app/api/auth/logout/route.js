import { NextResponse } from 'next/server';
import { SESSION_COOKIE } from '../../../../lib/admin-session.mjs';

export const runtime = 'nodejs';
export async function POST() {
  const response = NextResponse.json({ authenticated: false }, { headers: { 'Cache-Control': 'no-store' } });
  response.cookies.set(SESSION_COOKIE, '', { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict', path: '/', maxAge: 0, priority: 'high' });
  return response;
}
