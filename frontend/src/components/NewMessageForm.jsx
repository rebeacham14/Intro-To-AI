import { useEffect, useState } from 'react';

const EXAMPLES = [
  "I got locked out of my apartment and have nowhere to stay tonight.",
  'How do I request an official transcript?',
  "I'm really overwhelmed with finals and can't sleep.",
];

export default function NewMessageForm({ onSubmit, health, prefill, onPrefillUsed }) {
  const [message, setMessage] = useState('');
  const [channel, setChannel] = useState('Chat');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [last, setLast] = useState(null);

  // A question sent over from the Ask view
  useEffect(() => {
    if (prefill) {
      setMessage(prefill);
      onPrefillUsed?.();
    }
  }, [prefill, onPrefillUsed]);

  async function submit(e) {
    e.preventDefault();
    if (!message.trim()) return;
    setBusy(true);
    setError('');
    try {
      const item = await onSubmit({ message: message.trim(), channel });
      setLast(item);
      setMessage('');
    } catch (err) {
      setError(err.message || 'Triage failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>Triage a Message</h2>
        <span className="muted">
          {health.mode === 'backend' && health.ok ? `Sent to backend model${health.ollama?.model ? ` (${health.ollama.model})` : ''}` : 'Using mock classifier (placeholder)'}
        </span>
      </div>
      <form onSubmit={submit} className="triage-form">
        <textarea
          rows={3}
          placeholder="Paste or type a student message…"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          disabled={busy}
        />
        <div className="form-row">
          <select value={channel} onChange={(e) => setChannel(e.target.value)} disabled={busy} aria-label="Channel">
            <option>Chat</option>
            <option>SMS</option>
            <option>Email</option>
          </select>
          <div className="examples">
            <span className="muted">Try:</span>
            {EXAMPLES.map((ex) => (
              <button type="button" key={ex} className="chip" onClick={() => setMessage(ex)} disabled={busy}>
                {ex.length > 34 ? ex.slice(0, 34) + '…' : ex}
              </button>
            ))}
          </div>
          <button className="btn btn-primary" type="submit" disabled={busy || !message.trim()}>
            {busy ? 'Triaging…' : 'Run triage'}
          </button>
        </div>
      </form>
      {error && <p className="bad">{error}</p>}
      {last && !busy && (
        <p className="form-result">
          <strong>{last.id}</strong> → {last.predicted.route} ({last.predicted.urgency} urgency, {last.predicted.triageTimeSec}s).
          Live messages are excluded from the simulated metrics because they have no ground-truth label.
        </p>
      )}
    </section>
  );
}
