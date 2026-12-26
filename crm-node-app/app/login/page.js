import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { SESSION_COOKIE } from '../../lib/admin-session.mjs';
import { getAdminFromToken } from '../../lib/auth-service.mjs';
import LoginForm from '../../components/LoginForm.jsx';

export const dynamic = 'force-dynamic';

export default async function LoginPage() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (await getAdminFromToken(token)) redirect('/');
  return <LoginForm />;
}
