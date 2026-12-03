export default function Header({ health }) {
  const status =
    health.mode === 'mock'
      ? { cls: 'status-mock', text: 'Mock mode — no backend connected' }
      : health.ok
        ? { cls: 'status-ok', text: 'Backend connected' }
        : { cls: 'status-err', text: 'Backend unreachable — using local data' };

  return (
    <header className="header">
      <div>
        <h1>Advisor Triage Dashboard</h1>
        <p className="subtitle">AI-assisted routing of student messages to the right campus office</p>
      </div>
      <div className="header-right">
        <span className="badge badge-prototype">Prototype</span>
        <span className={`status ${status.cls}`}>
          <span className="dot" /> {status.text}
        </span>
      </div>
    </header>
  );
}
