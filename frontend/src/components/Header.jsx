export const VIEWS = [
  { id: 'triage', label: 'Triage Dashboard', icon: '▤' },
  { id: 'ask', label: 'Ask Billy (RAG)', icon: '?' },
  { id: 'knowledge', label: 'Knowledge Base', icon: '☰' },
];

function statusOf(health) {
  if (health.mode === 'mock') return { cls: 'status-mock', text: 'Mock mode: no backend connected' };
  if (!health.ok) return { cls: 'status-err', text: 'Backend unreachable: using local data' };
  if (health.ollama && !health.ollama.reachable) return { cls: 'status-err', text: 'Backend up, Ollama not running' };
  if (health.ollama?.missing?.length) return { cls: 'status-err', text: `Missing model: ${health.ollama.missing.join(', ')}` };
  if (health.rag?.error) return { cls: 'status-err', text: 'Knowledge base failed to load' };
  if (health.rag && !health.rag.ready) return { cls: 'status-mock', text: 'Backend connected: indexing documents…' };
  return { cls: 'status-ok', text: `Backend connected${health.ollama?.model ? ` · ${health.ollama.model}` : ''}` };
}

export default function Header({ health, view, onNavigate, liveCount }) {
  const status = statusOf(health);

  return (
    <header className="header-wrap">
      <div className="header">
        <div>
          <h1>Advisor Triage Dashboard</h1>
          <p className="subtitle">AI-assisted routing of student messages to the right campus office</p>
        </div>
        <div className="header-right">
          <span className="badge badge-prototype">Prototype</span>
          <span className={`status ${status.cls}`} title={health.rag?.error || ''}>
            <span className="dot" /> {status.text}
          </span>
        </div>
      </div>
      <nav className="tabs" aria-label="Views">
        {VIEWS.map((v) => (
          <a
            key={v.id}
            href={`#/${v.id}`}
            className={`tab ${view === v.id ? 'active' : ''}`}
            aria-current={view === v.id ? 'page' : undefined}
            onClick={(e) => {
              e.preventDefault();
              onNavigate(v.id);
            }}
          >
            <span className="tab-icon" aria-hidden>{v.icon}</span>
            {v.label}
            {v.id === 'triage' && liveCount > 0 && <span className="tab-count">{liveCount}</span>}
          </a>
        ))}
      </nav>
    </header>
  );
}
