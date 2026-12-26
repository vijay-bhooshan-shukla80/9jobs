'use client';

import { useEffect, useMemo, useState } from 'react';

const PAGE_SIZE = 25;
const text = (value) => value == null || value === '' ? '—' : String(value);

export default function ApplicationsView() {
  const [clients, setClients] = useState([]);
  const [clientId, setClientId] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [offset, setOffset] = useState(0);
  const [snapshot, setSnapshot] = useState(null);
  const [error, setError] = useState('');
  const [refreshEpoch, setRefreshEpoch] = useState(0);
  const [busy, setBusy] = useState(false);
  const selectedClient = useMemo(() => clients.find((client) => client.clientId === clientId), [clients, clientId]);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/applications?view=clients', { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('Could not load the Duplicate worksheet directory.');
        return response.json();
      })
      .then((body) => {
        setClients(body.clients || []);
        if (!clientId && body.clients?.length) setClientId(body.clients[0].clientId);
      })
      .catch((cause) => { if (cause.name !== 'AbortError') setError(cause.message); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!clientId) return undefined;
    const controller = new AbortController();
    const params = new URLSearchParams({ clientId, limit: String(PAGE_SIZE), offset: String(offset), q: search, status });
    if (refreshEpoch) params.set('refresh', '1');
    setBusy(true);
    setError('');
    fetch(`/api/applications?${params}`, { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(response.status === 401 ? 'Admin session expired. Sign in again.' : 'Duplicate Sheet data is unavailable.');
        return response.json();
      })
      .then(setSnapshot)
      .catch((cause) => { if (cause.name !== 'AbortError') setError(cause.message); })
      .finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [clientId, offset, search, status, refreshEpoch]);

  async function logout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    window.location.assign('/login');
  }

  function applySearch(event) {
    event.preventDefault();
    setOffset(0);
    setSearch(searchInput.trim());
  }

  function refresh() {
    setOffset(0);
    setRefreshEpoch((value) => value + 1);
  }

  const coverage = snapshot?.coverage?.current;
  const pages = snapshot ? Math.max(1, Math.ceil(snapshot.total / PAGE_SIZE)) : 0;
  const currentPage = snapshot ? Math.floor(snapshot.offset / PAGE_SIZE) + 1 : 0;

  return <main className="shell">
    <header className="topbar">
      <div><p className="eyebrow">9JOBS CRM</p><h1>Applications</h1></div>
      <button className="quiet" onClick={logout}>Sign out</button>
    </header>
    <section className="toolbar" aria-label="Application filters">
      <label>Client
        <select value={clientId} onChange={(event) => { setClientId(event.target.value); setOffset(0); }}>
          {clients.map((client) => <option key={client.clientId} value={client.clientId}>{client.name} · {client.sheetClientId || 'unmapped tab'}</option>)}
        </select>
      </label>
      <form onSubmit={applySearch} className="search-form">
        <label>Search Duplicate rows
          <input value={searchInput} onChange={(event) => setSearchInput(event.target.value)} placeholder="Position, company, contact…" />
        </label>
        <button type="submit">Search</button>
      </form>
      <label>Status
        <select value={status} onChange={(event) => { setStatus(event.target.value); setOffset(0); }}>
          <option value="all">All</option><option value="verified">Verified</option><option value="quarantined">Quarantined</option>
        </select>
      </label>
      <button className="quiet" onClick={refresh} disabled={busy}>Refresh source</button>
    </section>
    {coverage?.evidenceAvailable === false ? <p className="reason" role="status"><strong>Identity evidence unavailable.</strong> Every live non-empty Duplicate row is shown as quarantined; no row is labeled verified and no application ID is inferred. Worksheet labels come from the Duplicate workbook itself.</p> : null}
    {error ? <p className="error" role="alert">{error}</p> : null}
    <section className="summary" aria-live="polite">
      <div><span>Client</span><strong>{selectedClient?.name || 'Loading…'}</strong></div>
      <div><span>Rows in view</span><strong>{snapshot?.total ?? '—'}</strong></div>
      <div><span>Verified</span><strong>{coverage?.verifiedRecords ?? '—'}</strong></div>
      <div><span>Quarantined</span><strong>{coverage?.quarantinedOccurrences ?? '—'}</strong></div>
      <div><span>Refreshed</span><strong>{snapshot?.refreshedAt ? new Date(snapshot.refreshedAt).toLocaleString() : '—'}</strong></div>
    </section>
    <section className="record-list" aria-label="Duplicate Sheet applications">
      {busy && !snapshot ? <p>Loading Duplicate rows…</p> : null}
      {snapshot?.observations?.map((row) => <article className="record" key={row.reference}>
        <header className="record-head">
          <div><span className={`badge ${row.status}`}>{row.status}</span><h2>{text(row.fields?.Position || row.fields?.Company || row.reference)}</h2></div>
          {row.sourceApplicationId ? <span className="id">Application ID: {row.sourceApplicationId}</span> : null}
        </header>
        {row.reasonCode ? <p className="reason"><strong>{row.reasonCode}</strong>{row.detailCodes?.length ? ` · ${row.detailCodes.join(', ')}` : ''}</p> : null}
        {row.fields ? <dl className="fields">{Object.entries(row.fields).map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{text(value)}</dd></div>)}</dl> : <p className="muted">Source headers are ambiguous. Raw cells are preserved below for review.</p>}
        <details><summary>Raw Duplicate cells ({row.cells?.length || 0})</summary><ol>{row.cells?.map((cell, index) => <li key={index}><span>Column {index + 1}</span><code>{text(cell)}</code></li>)}</ol></details>
      </article>)}
      {snapshot && snapshot.observations.length === 0 ? <p className="empty">No rows match these filters.</p> : null}
    </section>
    {snapshot ? <nav className="pagination" aria-label="Application pages">
      <button className="quiet" disabled={offset === 0 || busy} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}>Previous</button>
      <span>Page {currentPage} of {pages} · {snapshot.total} rows</span>
      <button className="quiet" disabled={offset + PAGE_SIZE >= snapshot.total || busy} onClick={() => setOffset(offset + PAGE_SIZE)}>Next</button>
    </nav> : null}
  </main>;
}
