import { requireAdminPage } from '../lib/page-auth.mjs';
import ApplicationsView from '../components/ApplicationsView.jsx';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  await requireAdminPage();
  return <ApplicationsView />;
}
