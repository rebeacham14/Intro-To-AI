import { useMemo, useState } from 'react';
import { ROUTES } from '../data/scenarios.js';

const URGENCY_ORDER = { high: 0, medium: 1, low: 2 };

export function UrgencyPill({ level }) {
  return <span className={`pill pill-${level}`}>{level}</span>;
}

export default function TriageQueue({ items, selectedId, onSelect }) {
  const [query, setQuery] = useState('');
  const [urgency, setUrgency] = useState('all');
  const [route, setRoute] = useState('all');
  const [sort, setSort] = useState('urgency');

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = items.filter(
      (x) =>
        (urgency === 'all' || x.predicted.urgency === urgency) &&
        (route === 'all' || x.predicted.route === route) &&
        (!q || x.studentMessage.toLowerCase().includes(q) || x.id.toLowerCase().includes(q) || x.predicted.category.toLowerCase().includes(q))
    );
    return [...filtered].sort((a, b) =>
      sort === 'urgency'
        ? URGENCY_ORDER[a.predicted.urgency] - URGENCY_ORDER[b.predicted.urgency] || b.receivedAt.localeCompare(a.receivedAt)
        : b.receivedAt.localeCompare(a.receivedAt)
    );
  }, [items, query, urgency, route, sort]);

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>Triage Queue</h2>
        <span className="muted">{rows.length} of {items.length} messages</span>
      </div>

      <div className="filters">
        <input
          type="search"
          placeholder="Search messages, IDs, categories…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select value={urgency} onChange={(e) => setUrgency(e.target.value)} aria-label="Filter by urgency">
          <option value="all">All urgencies</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>
        <select value={route} onChange={(e) => setRoute(e.target.value)} aria-label="Filter by office">
          <option value="all">All offices</option>
          {ROUTES.map((r) => (
            <option key={r} value={r}>{r}</option>
          ))}
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort">
          <option value="urgency">Sort: urgency</option>
          <option value="recent">Sort: most recent</option>
        </select>
      </div>

      <div className="table-wrap">
        <table className="queue">
          <thead>
            <tr>
              <th>ID</th>
              <th>Urgency</th>
              <th>Message</th>
              <th>Routed to</th>
              <th>Result</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={5} className="empty">No messages match these filters.</td>
              </tr>
            )}
            {rows.map((x) => {
              const correct = x.expected ? x.expected.route === x.predicted.route : null;
              return (
                <tr
                  key={x.id}
                  className={`${x.id === selectedId ? 'selected' : ''} ${x.predicted.urgency === 'high' ? 'row-high' : ''}`}
                  onClick={() => onSelect(x.id)}
                  tabIndex={0}
                  onKeyDown={(e) => e.key === 'Enter' && onSelect(x.id)}
                >
                  <td className="mono">
                    {x.id}
                    <div className={`tag tag-${x.kind}`}>{x.kind === 'live' ? 'Live' : 'Synthetic'}</div>
                  </td>
                  <td><UrgencyPill level={x.predicted.urgency} /></td>
                  <td className="msg">{x.studentMessage}</td>
                  <td>{x.predicted.route}</td>
                  <td>
                    {correct === null ? (
                      <span className="muted">unlabeled</span>
                    ) : correct ? (
                      <span className="ok">✓ correct</span>
                    ) : (
                      <span className="bad">✗ misroute</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
