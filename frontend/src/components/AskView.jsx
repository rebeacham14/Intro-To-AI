import { useEffect, useRef, useState } from 'react';

const EXAMPLES = [
  'I have a financial aid hold. What do I do?',
  'How do I get a permission number for a full class?',
  'What happens if I fail SAP? Can I appeal?',
  'I was placed on academic notice. What does that mean?',
];

const STATUS = {
  verified: { label: 'Citations verified', cls: 'status-verified', note: 'Every check passed.' },
  partial: { label: 'Partially verified', cls: 'status-partial', note: 'Citations are real, but some sentences are uncited or weakly supported. See "Citation check".' },
  withheld: { label: 'Answer withheld', cls: 'status-withheld', note: 'The model failed the citation check twice, so its answer is not shown. The sources it found are listed below.' },
  'no-context': { label: 'No matching policy', cls: 'status-partial', note: 'Nothing in the knowledge base was similar enough to answer from, so the model was not asked.' },
  safety: { label: 'Safety response', cls: 'status-withheld', note: 'Crisis language detected. A fixed safety message is shown instead of a generated answer.' },
};

// Render the reply: paragraphs, numbered/bulleted lines, **bold**, and [S1] chips
function Reply({ text, onCite }) {
  const lines = text.split('\n').filter((line) => line.trim());
  return (
    <div className="reply">
      {lines.map((line, i) => {
        const parts = line.split(/(\[\s*S\d+(?:\s*[,;]\s*S\d+)*\s*\]|\*\*[^*]+\*\*)/gi);
        return (
          <p key={i} className={/^\s*(\d+[.)]|[-*•])\s/.test(line) ? 'reply-step' : ''}>
            {parts.map((part, j) => {
              if (/^\[\s*S\d+/i.test(part)) {
                return part
                  .replace(/[[\]\s]/g, '')
                  .split(/[,;]/)
                  .map((id) => (
                    <button key={`${j}-${id}`} type="button" className="cite" onClick={() => onCite(id.toUpperCase())}>
                      {id.toUpperCase()}
                    </button>
                  ));
              }
              if (/^\*\*.+\*\*$/.test(part)) return <strong key={j}>{part.slice(2, -2)}</strong>;
              return part.replace(/^\s*[-*•]\s/, '• ');
            })}
          </p>
        );
      })}
    </div>
  );
}

function SourceItem({ doc, open, onToggle, refCallback }) {
  return (
    <details className={`source ${doc.cited ? 'source-cited' : ''}`} open={open} ref={refCallback}>
      <summary
        onClick={(e) => {
          e.preventDefault();
          onToggle();
        }}
      >
        <span className="source-id">{doc.id}</span>
        <span className="source-title">{doc.title}</span>
        {doc.cited && <span className="tag tag-cited">cited</span>}
        <span className="source-score" title="Cosine similarity to the question">{doc.score.toFixed(2)}</span>
      </summary>
      <div className="source-body">
        <div className="source-meta">
          {doc.office && <span>Office: <strong>{doc.office}</strong></span>}
          <span>Folder: {doc.folder}</span>
          {doc.rules?.length > 0 && <span>Rules: {doc.rules.join(', ')}</span>}
        </div>
        <a href={doc.source} target="_blank" rel="noreferrer">Open source page ↗</a>
        <pre className="source-text">{doc.content}</pre>
      </div>
    </details>
  );
}

function CitationCheck({ check }) {
  if (!check) return null;
  return (
    <details className="section">
      <summary>
        Citation check
        <span className="muted">
          {' '}· {check.citedClaimCount}/{check.claimCount} sentences cited
          {check.errors.length > 0 && ` · ${check.errors.length} error(s)`}
          {check.warnings.length > 0 && ` · ${check.warnings.length} warning(s)`}
        </span>
      </summary>
      <div className="section-body">
        <div className="coverage">
          <div className="coverage-bar" style={{ width: `${Math.round(check.coverage * 100)}%` }} />
        </div>
        <p className="muted">Citation coverage: {Math.round(check.coverage * 100)}% of factual sentences</p>
        <ul className="checklist">
          <li className={check.invalidCitations.length ? 'bad' : 'ok'}>
            {check.invalidCitations.length ? `✗ Made-up source IDs: ${check.invalidCitations.join(', ')}` : '✓ All source IDs exist'}
          </li>
          <li className={check.hasCitations ? 'ok' : 'bad'}>
            {check.hasCitations ? '✓ Answer cites at least one source' : '✗ Answer has no citations'}
          </li>
          <li className={check.inventedUrls.length ? 'bad' : 'ok'}>
            {check.inventedUrls.length ? `✗ Links not in sources: ${check.inventedUrls.join(', ')}` : '✓ No made-up links'}
          </li>
          <li className={check.weaklySupported.length ? 'warn' : 'ok'}>
            {check.weaklySupported.length
              ? `⚠ ${check.weaklySupported.length} cited sentence(s) share few key words with their source`
              : '✓ Cited sentences match their sources'}
          </li>
        </ul>
        {check.uncitedClaims.length > 0 && (
          <>
            <h3>Uncited sentences</h3>
            <ul className="claims">
              {check.uncitedClaims.map((c) => <li key={c}>{c}</li>)}
            </ul>
          </>
        )}
        {check.weaklySupported.length > 0 && (
          <>
            <h3>Weakly supported</h3>
            <ul className="claims">
              {check.weaklySupported.map((w) => (
                <li key={w.claim}>{w.claim} <span className="muted">({w.ids.join(', ')}, {Math.round(w.overlap * 100)}% word overlap)</span></li>
              ))}
            </ul>
          </>
        )}
      </div>
    </details>
  );
}

function Answer({ entry, onSendToTriage }) {
  const { result } = entry;
  const [openIds, setOpenIds] = useState(() => new Set());
  const refs = useRef({});

  useEffect(() => setOpenIds(new Set()), [entry.id]);

  const used = result.retrievedSources.filter((d) => d.usedInPrompt);
  const unused = result.retrievedSources.filter((d) => !d.usedInPrompt);
  const status = STATUS[result.status] || STATUS.partial;

  function toggle(id) {
    setOpenIds((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  function cite(id) {
    setOpenIds((prev) => new Set(prev).add(id));
    requestAnimationFrame(() => refs.current[id]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }));
  }

  return (
    <>
      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>Answer <span className={`badge ${status.cls}`}>{status.label}</span></h2>
            <p className="panel-note">{status.note}</p>
          </div>
          <span className="muted nowrap">
            {result.model ? `${result.model} · ` : ''}{result.elapsedSec}s{result.attempts > 1 ? ' · retried once' : ''}
          </span>
        </div>

        <blockquote className="message">{entry.question}</blockquote>
        <Reply text={result.reply} onCite={cite} />

        <div className="answer-foot">
          <span>
            Suggested office: <strong>{result.suggestedOffice}</strong>
          </span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onSendToTriage(entry.question)}>
            Send to triage queue →
          </button>
        </div>
      </section>

      {used.length > 0 && (
        <section className="panel">
          <div className="panel-head">
            <h2>Sources ({used.filter((d) => d.cited).length} cited of {used.length})</h2>
            <div className="btn-group">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpenIds(new Set(used.map((d) => d.id)))}>Expand all</button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpenIds(new Set())}>Collapse all</button>
            </div>
          </div>
          {used.map((doc) => (
            <SourceItem
              key={doc.id}
              doc={doc}
              open={openIds.has(doc.id)}
              onToggle={() => toggle(doc.id)}
              refCallback={(el) => (refs.current[doc.id] = el)}
            />
          ))}
        </section>
      )}

      <CitationCheck check={result.citationValidation} />

      {unused.length > 0 && (
        <details className="section">
          <summary>
            Other passages found <span className="muted">· {unused.length} below the relevance cutoff, not shown to the model</span>
          </summary>
          <div className="section-body">
            {unused.map((doc, i) => (
              <SourceItem key={i} doc={doc} open={openIds.has(`u${i}`)} onToggle={() => toggle(`u${i}`)} />
            ))}
          </div>
        </details>
      )}
    </>
  );
}

export default function AskView({ history, activeId, onAsk, onSelect, onSendToTriage, health }) {
  const [question, setQuestion] = useState('');
  const active = history.find((h) => h.id === activeId) || null;
  const busy = history.some((h) => h.state === 'pending');
  const unavailable = health.mode !== 'backend' || !health.ok;

  function submit(e) {
    e.preventDefault();
    if (!question.trim() || busy) return;
    onAsk(question.trim());
    setQuestion('');
  }

  return (
    <div className="workspace">
      <div className="column-main">
        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>Ask Billy-PECAR <span className="badge badge-prototype">RAG</span></h2>
              <p className="panel-note">Answers come only from the CPP policy documents in the knowledge base, with citations you can open.</p>
            </div>
          </div>
          {unavailable && (
            <p className="notice">
              {health.mode === 'mock'
                ? 'Mock mode: set VITE_USE_BACKEND=true in frontend/.env, then restart the frontend.'
                : 'Backend unreachable. Start it with npm start in the backend folder.'}
            </p>
          )}
          {health.ok && health.rag && !health.rag.ready && (
            <p className="notice">Knowledge base is still indexing; your first question may take longer.</p>
          )}
          <form onSubmit={submit} className="triage-form">
            <textarea
              rows={3}
              placeholder="Ask a question about a CPP policy, hold, or form…"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) submit(e);
              }}
              disabled={busy}
            />
            <div className="form-row">
              <div className="examples">
                <span className="muted">Try:</span>
                {EXAMPLES.map((ex) => (
                  <button type="button" key={ex} className="chip" onClick={() => setQuestion(ex)} disabled={busy}>
                    {ex.length > 38 ? ex.slice(0, 38) + '…' : ex}
                  </button>
                ))}
              </div>
              <button className="btn btn-primary" type="submit" disabled={busy || !question.trim() || unavailable}>
                {busy ? 'Thinking…' : 'Ask'}
              </button>
            </div>
          </form>
        </section>

        {active?.state === 'pending' && (
          <section className="panel">
            <p className="muted">Retrieving policies and generating a cited answer… (usually 5–20 seconds)</p>
            <div className="progress"><div className="progress-bar progress-indeterminate" /></div>
          </section>
        )}
        {active?.state === 'error' && (
          <section className="panel"><p className="bad">{active.error}</p></section>
        )}
        {active?.state === 'done' && <Answer entry={active} onSendToTriage={onSendToTriage} />}
        {!active && (
          <section className="panel detail-empty">
            <p className="muted">Ask a question to see the answer, its citations, and how well they were verified.</p>
          </section>
        )}
      </div>

      <aside className="column-side">
        <section className="panel">
          <div className="panel-head">
            <h2>History</h2>
            <span className="muted">{history.length}</span>
          </div>
          {history.length === 0 ? (
            <p className="muted">Questions you ask this session appear here.</p>
          ) : (
            <ul className="history">
              {history.map((h) => (
                <li key={h.id}>
                  <button type="button" className={`history-item ${h.id === activeId ? 'active' : ''}`} onClick={() => onSelect(h.id)}>
                    <span className="history-q">{h.question}</span>
                    <span className="muted">
                      {h.state === 'pending' ? 'answering…' : h.state === 'error' ? 'error' : STATUS[h.result.status]?.label}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </aside>
    </div>
  );
}
