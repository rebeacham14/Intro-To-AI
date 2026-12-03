import { BASELINE_METRICS } from '../data/baseline.js';

function StatCard({ label, value, hint, tone }) {
  return (
    <div className={`stat ${tone ? `stat-${tone}` : ''}`}>
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {hint && <div className="stat-hint">{hint}</div>}
    </div>
  );
}

export default function MetricsPanel({ metrics, total, replaying, loading, onReplay, predictionSource }) {
  const progress = total ? (metrics.count / total) * 100 : 0;

  return (
    <section className="metrics">
      <div className="panel panel-simulated">
        <div className="panel-head">
          <div>
            <h2>
              Triage Performance <span className="badge badge-simulated">Simulated</span>
            </h2>
            <p className="panel-note">
              Live counters computed from {total || '25+'} synthetic test scenarios — not production data.
            </p>
            <p className="panel-note">
              {predictionSource === 'placeholder'
                ? 'Predictions: placeholder values. Run "npm run evaluate" in the backend to score the real model.'
                : `Predictions: real output from ${predictionSource} (safety rules + LLM triage).`}
            </p>
          </div>
          <button className="btn btn-ghost" onClick={onReplay} disabled={replaying || loading}>
            {replaying ? 'Evaluating…' : '↻ Replay evaluation'}
          </button>
        </div>

        <div className="progress" aria-label="Evaluation progress">
          <div className="progress-bar" style={{ width: `${progress}%` }} />
        </div>
        <div className="progress-label">
          {metrics.count} / {total} scenarios evaluated
        </div>

        <div className="stats">
          <StatCard
            label="Avg. Triage Time"
            value={`${metrics.avgTriageTime.toFixed(1)} sec`}
            hint="Mean model time per message"
          />
          <StatCard
            label="Escalation Routing Accuracy"
            value={`${Math.round(metrics.routingAccuracy)}%`}
            hint={`${metrics.correctRoutes} of ${metrics.count} routed to correct office`}
            tone="good"
          />
          <StatCard
            label="High-Urgency Flags Detected"
            value={metrics.highUrgency}
            hint="Messages escalated for same-day response"
            tone="alert"
          />
          <StatCard
            label="Urgency Label Accuracy"
            value={`${Math.round(metrics.urgencyAccuracy)}%`}
            hint="Predicted vs. expected urgency"
          />
        </div>
      </div>

      <div className="panel panel-baseline">
        <h2>
          Baseline Engagement <span className="badge badge-real">Public reports</span>
        </h2>
        <p className="panel-note">Real-world reference figures (CPP / Mainstay).</p>
        <ul className="baseline-list">
          {BASELINE_METRICS.map((m) => (
            <li key={m.label}>
              <span className="baseline-label">{m.label}</span>
              <span className="baseline-value">
                {m.value == null ? <span className="muted" title="Add value + citation in src/data/baseline.js">— needs source</span> : `${m.value}${m.unit === '%' ? '%' : ` ${m.unit}`}`}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
