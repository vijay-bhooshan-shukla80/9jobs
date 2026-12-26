import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { SESSION_COOKIE } from './admin-session.mjs';
import { getAdminFromToken } from './auth-service.mjs';

export async function requireAdminPage() {
  const cookieStore = await cookies();
  const admin = await getAdminFromToken(cookieStore.get(SESSION_COOKIE)?.value);
  if (!admin) redirect('/login');
  return admin;
}
