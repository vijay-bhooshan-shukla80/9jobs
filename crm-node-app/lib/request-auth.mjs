import { SESSION_COOKIE } from './admin-session.mjs';
import { getAdminFromToken } from './auth-service.mjs';

export function readCookie(request, name = SESSION_COOKIE) {
  const cookie = request.headers.get('cookie') || '';
  for (const part of cookie.split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    if (part.slice(0, index).trim() === name) return decodeURIComponent(part.slice(index + 1).trim());
  }
  return null;
}

export async function requireCrmAdmin(request) {
  return getAdminFromToken(readCookie(request));
}
