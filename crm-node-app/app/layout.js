import './styles.css';

export const metadata = {
  title: '9Jobs CRM',
  description: 'Read-only view of approved 9Jobs Duplicate Sheet application data.',
};

export default function RootLayout({ children }) {
  return <html lang="en"><body>{children}</body></html>;
}
