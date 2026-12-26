'use client';

import { useState } from 'react';

export default function LoginForm() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      if (!response.ok) throw new Error('Sign-in failed. Check your Admin credentials or try again later.');
      window.location.assign('/');
    } catch (error) {
      setMessage(error.message || 'Sign-in is unavailable.');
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
        <label htmlFor="password">Password</label>
        <input id="password" name="password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
        <button disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
      <a className="forgot-password-link" href="https://9jobs.co/admin/forgot-password">
        Forgot password?
      </a>
      {message ? <p className="error" role="alert">{message}</p> : null}
    </section>
  </main>;
}
