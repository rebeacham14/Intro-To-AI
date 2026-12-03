import { UrgencyPill } from './TriageQueue.jsx';

function fmt(iso) {
  return new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

const METHOD_LABEL = {
  'safety-rule': 'Safety rule (deterministic, overrides the model)',
  llm: 'Language model classification',
  'keyword-fallback': 'Keyword rules (model unavailable)',
};

export default function DetailPanel({ item, onClose, onAsk, health }) {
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
        {p.method && (
          <>
            <dt>Decided by</dt>
            <dd>{METHOD_LABEL[p.method] || p.method}</dd>
          </>
        )}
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

      {p.relatedSources?.length > 0 && (
        <details className="section section-inline">
          <summary>Related policies <span className="muted">· {p.relatedSources.length}</span></summary>
          <ul className="related">
            {p.relatedSources.map((s) => (
              <li key={s.source}>
                <a href={s.source} target="_blank" rel="noreferrer">{s.title} ↗</a>
                <span className="muted"> {s.office ? `· ${s.office} ` : ''}· {s.score.toFixed(2)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}

      {health?.mode === 'backend' && health.ok && p.urgency !== 'high' && (
        <button type="button" className="btn btn-ghost btn-sm ask-btn" onClick={() => onAsk(item.studentMessage)}>
          Draft a cited answer with Billy →
        </button>
      )}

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
