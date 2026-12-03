import { useEffect, useMemo, useState } from 'react';
import { getSources } from '../api/client.js';

const UNASSIGNED = 'Not mapped to an office';

export default function KnowledgeBase({ health }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [office, setOffice] = useState('all');
  const [folder, setFolder] = useState('all');
  const [query, setQuery] = useState('');

  function load() {
    setError('');
    getSources().then(setData).catch((err) => setError(err.message));
  }

  useEffect(load, [health.ok]);

  const folders = useMemo(() => [...new Set((data?.documents || []).map((d) => d.folder))], [data]);

  const groups = useMemo(() => {
    if (!data) return [];
    const q = query.trim().toLowerCase();
    const docs = data.documents.filter(
      (d) =>
        (office === 'all' || (d.office || UNASSIGNED) === office) &&
        (folder === 'all' || d.folder === folder) &&
        (!q || d.title.toLowerCase().includes(q) || d.rules.join(' ').toLowerCase().includes(q))
    );
    const names = [...data.offices.map((o) => o.name), UNASSIGNED];
    return names
      .filter((name) => office === 'all' || name === office)
      .map((name) => ({
        name,
        description: data.offices.find((o) => o.name === name)?.description,
        docs: docs.filter((d) => (d.office || UNASSIGNED) === name),
      }))
      .filter((g) => g.docs.length > 0 || (!q && folder === 'all' && g.name !== UNASSIGNED));
  }, [data, office, folder, query]);

  if (error) {
    return (
      <section className="panel">
        <h2>Knowledge Base</h2>
        <p className="notice">{error}</p>
        <button className="btn btn-ghost btn-sm" onClick={load}>Retry</button>
      </section>
    );
  }
  if (!data) return <section className="panel"><p className="muted">Loading knowledge base…</p></section>;

  const totalChunks = data.documents.reduce((sum, d) => sum + d.chunks, 0);
  const missing = data.offices.filter((o) => !data.documents.some((d) => d.office === o.name));

  return (
    <div className="kb">
      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>Knowledge Base <span className="badge badge-real">{data.documents.length} documents</span></h2>
            <p className="panel-note">
              {totalChunks} searchable chunks from {folders.length} folder(s): {folders.join(', ')}.
              {!data.ready && ' Still indexing…'}
            </p>
          </div>
          <button className="btn btn-ghost btn-sm" onClick={load}>↻ Refresh</button>
        </div>

        <div className="filters">
          <input type="search" placeholder="Search titles and rule IDs…" value={query} onChange={(e) => setQuery(e.target.value)} />
          <select value={office} onChange={(e) => setOffice(e.target.value)} aria-label="Filter by office">
            <option value="all">All offices</option>
            {data.offices.map((o) => <option key={o.name} value={o.name}>{o.name}</option>)}
            <option value={UNASSIGNED}>{UNASSIGNED}</option>
          </select>
          <select value={folder} onChange={(e) => setFolder(e.target.value)} aria-label="Filter by folder">
            <option value="all">All folders</option>
            {folders.map((f) => <option key={f} value={f}>{f}</option>)}
          </select>
        </div>

        {missing.length > 0 && (
          <p className="notice">
            No documents yet for: <strong>{missing.map((o) => o.name).join(', ')}</strong>. Triage can still route
            to these offices, but the assistant can&apos;t answer their policy questions. Add <code>.txt</code> files to{' '}
            <code>cpp_docs_extra/</code> (format in its README) and restart the backend.
          </p>
        )}
      </section>

      {groups.map((g) => (
        <details key={g.name} className="section" open={g.docs.length > 0 && groups.length <= 3}>
          <summary>
            {g.name} <span className="muted">· {g.docs.length} document{g.docs.length === 1 ? '' : 's'}</span>
          </summary>
          <div className="section-body">
            {g.description && <p className="muted">{g.description}</p>}
            {g.docs.length === 0 ? (
              <p className="muted">No documents.</p>
            ) : (
              <table className="queue kb-table">
                <thead>
                  <tr><th>Title</th><th>Rules</th><th>Folder</th><th>Chunks</th></tr>
                </thead>
                <tbody>
                  {g.docs.map((d) => (
                    <tr key={d.source}>
                      <td><a href={d.source} target="_blank" rel="noreferrer">{d.title} ↗</a></td>
                      <td className="mono">{d.rules.join(', ')}</td>
                      <td>{d.folder}</td>
                      <td>{d.chunks}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </details>
      ))}
    </div>
  );
}
