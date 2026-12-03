import { useEffect, useMemo, useRef, useState } from 'react';
import { checkHealth, getScenarios, triageMessage } from './api/client.js';
import { computeMetrics } from './metrics.js';
import Header from './components/Header.jsx';
import MetricsPanel from './components/MetricsPanel.jsx';
import TriageQueue from './components/TriageQueue.jsx';
import DetailPanel from './components/DetailPanel.jsx';
import NewMessageForm from './components/NewMessageForm.jsx';
import Footnote from './components/Footnote.jsx';

const REPLAY_STEP_MS = 180;

export default function App() {
  const [scenarios, setScenarios] = useState([]);
  const [evaluated, setEvaluated] = useState(0); // how many scenarios have been "run" so far
  const [replaying, setReplaying] = useState(false);
  const [liveItems, setLiveItems] = useState([]); // messages triaged in this session
  const [selectedId, setSelectedId] = useState(null);
  const [health, setHealth] = useState({ mode: 'mock', ok: true });
  const [loading, setLoading] = useState(true);
  const timer = useRef(null);

  useEffect(() => {
    Promise.all([getScenarios(), checkHealth()]).then(([data, h]) => {
      setScenarios(data);
      setHealth(h);
      setLoading(false);
      startReplay(data.length);
    });
    return () => clearInterval(timer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function startReplay(total = scenarios.length) {
    clearInterval(timer.current);
    setEvaluated(0);
    setReplaying(true);
    timer.current = setInterval(() => {
      setEvaluated((n) => {
        if (n + 1 >= total) {
          clearInterval(timer.current);
          setReplaying(false);
          return total;
        }
        return n + 1;
      });
    }, REPLAY_STEP_MS);
  }

  const evaluatedScenarios = useMemo(() => scenarios.slice(0, evaluated), [scenarios, evaluated]);
  const metrics = useMemo(() => computeMetrics(evaluatedScenarios), [evaluatedScenarios]);

  const allItems = useMemo(
    () => [
      ...liveItems,
      ...evaluatedScenarios.map((x) => ({ ...x, kind: 'synthetic' })),
    ],
    [liveItems, evaluatedScenarios]
  );
  const selected = allItems.find((x) => x.id === selectedId) || null;

  async function handleSubmit({ message, channel }) {
    const predicted = await triageMessage(message, channel);
    const item = {
      id: `LIVE-${String(liveItems.length + 1).padStart(3, '0')}`,
      kind: 'live',
      channel,
      receivedAt: new Date().toISOString(),
      studentMessage: message,
      expected: null,
      predicted,
    };
    setLiveItems((items) => [item, ...items]);
    setSelectedId(item.id);
    return item;
  }

  return (
    <div className="app">
      <Header health={health} />
      <main className="layout">
        <MetricsPanel
          metrics={metrics}
          total={scenarios.length}
          replaying={replaying}
          loading={loading}
          onReplay={() => startReplay()}
        />
        <div className="workspace">
          <div className="column-main">
            <NewMessageForm onSubmit={handleSubmit} health={health} />
            <TriageQueue items={allItems} selectedId={selectedId} onSelect={setSelectedId} />
          </div>
          <aside className="column-side">
            <DetailPanel item={selected} onClose={() => setSelectedId(null)} />
          </aside>
        </div>
      </main>
      <Footnote />
    </div>
  );
}
