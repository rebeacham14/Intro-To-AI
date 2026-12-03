import { UrgencyPill } from './TriageQueue.jsx';

function fmt(iso) {
  return new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export default function DetailPanel({ item, onClose }) {
  if (!item) {
    return (
      <section className="panel detail detail-empty">
        <h2>Message Details</h2>
        <p className="muted">Select a message in the queue to see the AI's triage decision and reasoning.</p>
      </section>
    );
  }

  const p = item.predicted;
  const correct = item.expected ? item.expected.route === p.route : null;

  return (
    <section className="panel detail">
      <div className="panel-head">
        <h2>Message Details</h2>
        <button className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close details">✕</button>
      </div>

      <div className="detail-meta">
        <span className="mono">{item.id}</span>
        <span>·</span>
        <span>{item.channel}</span>
        <span>·</span>
        <span>{fmt(item.receivedAt)}</span>
        <span className={`tag tag-${item.kind}`}>
          {item.kind === 'live' ? (p.source === 'backend' ? 'Live · backend' : 'Live · mock classifier') : 'Synthetic scenario'}
        </span>
      </div>

      <blockquote className="message">{item.studentMessage}</blockquote>

      <dl className="kv">
        <dt>Urgency</dt>
        <dd><UrgencyPill level={p.urgency} /></dd>
        <dt>Routed to</dt>
        <dd><strong>{p.route}</strong></dd>
        <dt>Category</dt>
        <dd>{p.category}</dd>
        <dt>Confidence</dt>
        <dd>
          <div className="confidence">
            <div className="confidence-bar" style={{ width: `${Math.round(p.confidence * 100)}%` }} />
          </div>
          {Math.round(p.confidence * 100)}%
        </dd>
        <dt>Triage time</dt>
        <dd>{p.triageTimeSec} sec</dd>
        {p.flags?.length > 0 && (
          <>
            <dt>Flags</dt>
            <dd className="flags">
              {p.flags.map((f) => <span key={f} className="flag">{f}</span>)}
            </dd>
          </>
        )}
      </dl>

      <div className="rationale">
        <h3>AI rationale</h3>
        <p>{p.rationale}</p>
      </div>

      {item.expected && (
        <div className={`eval ${correct ? 'eval-ok' : 'eval-bad'}`}>
          <h3>Evaluation (ground truth)</h3>
          <p>
            Expected: <strong>{item.expected.route}</strong> · <UrgencyPill level={item.expected.urgency} />
          </p>
          <p>{correct ? '✓ Routing matched the expected office.' : '✗ Routing did not match the expected office.'}</p>
        </div>
      )}

      {p.urgency === 'high' && (
        <div className="escalation">
          ⚠ High urgency — advisor should respond same day. Crisis cases follow the campus emergency protocol.
        </div>
      )}
    </section>
  );
}
