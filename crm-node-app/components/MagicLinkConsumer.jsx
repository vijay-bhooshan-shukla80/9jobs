'use client';

import { useEffect, useState } from 'react';

export default function MagicLinkConsumer() {
  const [message, setMessage] = useState('Checking your sign-in link…');

  useEffect(() => {
    let cancelled = false;
    const fragment = window.location.hash.startsWith('#') ? window.location.hash.slice(1) : '';
    const token = new URLSearchParams(fragment).get('token');
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    if (!token) {
      setMessage('This sign-in link is invalid or has expired. Request a new link.');
      return undefined;
    }

    fetch('/api/auth/magic/consume', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token }),
      cache: 'no-store',
    }).then((response) => {
      if (!response.ok) throw new Error('invalid');
      if (!cancelled) window.location.replace('/');
    }).catch(() => {
      if (!cancelled) setMessage('This sign-in link is invalid or has expired. Request a new link.');
    });

    return () => { cancelled = true; };
  }, []);

  return <main className="login-wrap"><section className="login-card"><p className="eyebrow">9JOBS CRM</p><h1>Secure sign in</h1><p className="muted" role="status">{message}</p></section></main>;
}
