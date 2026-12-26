'use client';

import { useState } from 'react';

export default function LoginForm() {
  const [email, setEmail] = useState('info@9jobs.co');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch('/api/auth/magic/request', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      if (!response.ok) throw new Error('Email sign-in is currently unavailable. Try again later.');
      setMessage('If this is the authorized Admin address, a one-time sign-in link will arrive shortly.');
    } catch (error) {
      setMessage(error.message || 'Email sign-in is currently unavailable.');
    } finally {
      setBusy(false);
    }
  }

  return <main className="login-wrap">
    <section className="login-card">
      <p className="eyebrow">9JOBS CRM</p>
      <h1>Admin sign in</h1>
      <p className="muted">Read-only application data from the existing Duplicate Sheet.</p>
      <form onSubmit={submit}>
        <label htmlFor="email">Admin email</label>
        <input id="email" name="email" type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} required />
        <p className="muted">A single-use sign-in link will be sent only to the authorized Admin mailbox.</p>
        <button disabled={busy}>{busy ? 'Sending…' : 'Email me a sign-in link'}</button>
      </form>
      {message ? <p className="error" role="alert">{message}</p> : null}
    </section>
  </main>;
}
