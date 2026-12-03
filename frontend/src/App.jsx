import { useEffect, useMemo, useRef, useState } from 'react';
import { askQuestion, checkHealth, getScenarios, triageMessage } from './api/client.js';
import { computeMetrics } from './metrics.js';
import Header, { VIEWS } from './components/Header.jsx';
import MetricsPanel from './components/MetricsPanel.jsx';
import TriageQueue from './components/TriageQueue.jsx';
import DetailPanel from './components/DetailPanel.jsx';
import NewMessageForm from './components/NewMessageForm.jsx';
import AskView from './components/AskView.jsx';
import KnowledgeBase from './components/KnowledgeBase.jsx';
import Footnote from './components/Footnote.jsx';

const REPLAY_STEP_MS = 180;
const HEALTH_POLL_MS = 10000;

function viewFromHash() {
  const id = window.location.hash.replace(/^#\/?/, '');
  return VIEWS.some((v) => v.id === id) ? id : 'triage';
}

export default function App() {
  const [view, setView] = useState(viewFromHash);
  const [scenarios, setScenarios] = useState([]);
  const [evaluated, setEvaluated] = useState(0); // how many scenarios have been "run" so far
  const [replaying, setReplaying] = useState(false);
  const [liveItems, setLiveItems] = useState([]); // messages triaged in this session
  const [selectedId, setSelectedId] = useState(null);
  const [health, setHealth] = useState({ mode: 'mock', ok: true });
  const [loading, setLoading] = useState(true);
  const [askHistory, setAskHistory] = useState([]); // RAG questions asked this session
  const [activeAskId, setActiveAskId] = useState(null);
  const [prefill, setPrefill] = useState('');
  const timer = useRef(null);

  // Hash routing so the browser back button moves between views
  useEffect(() => {
    const onHash = () => setView(viewFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  function navigate(id) {
    window.location.hash = `/${id}`;
    setView(id);
  }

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

  // Keep the status badge current (backend restarts, indexing finishing, Ollama stopping)
  useEffect(() => {
    if (health.mode !== 'backend') return undefined;
    const id = setInterval(() => checkHealth().then(setHealth), HEALTH_POLL_MS);
    return () => clearInterval(id);
  }, [health.mode]);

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
  const predictionSource = useMemo(() => {
    const models = [...new Set(scenarios.map((x) => x.predictedBy).filter(Boolean))];
    return models.filter((m) => m !== 'placeholder').join(', ') || 'placeholder';
  }, [scenarios]);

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
      id: `LIVE-${String(Date.now()).slice(-6)}`,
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

  async function handleAsk(question) {
    const id = `Q${Date.now()}`;
    setAskHistory((h) => [{ id, question, state: 'pending' }, ...h]);
    setActiveAskId(id);
    try {
      const result = await askQuestion(question);
      setAskHistory((h) => h.map((x) => (x.id === id ? { ...x, state: 'done', result } : x)));
    } catch (err) {
      setAskHistory((h) => h.map((x) => (x.id === id ? { ...x, state: 'error', error: err.message } : x)));
    }
  }

  function sendToTriage(message) {
    setPrefill(message);
    navigate('triage');
  }

  return (
    <div className="app">
      <Header health={health} view={view} onNavigate={navigate} liveCount={liveItems.length} />
      <main className="layout">
        {view === 'triage' && (
          <>
            <MetricsPanel
              metrics={metrics}
              total={scenarios.length}
              replaying={replaying}
              loading={loading}
              onReplay={() => startReplay()}
              predictionSource={predictionSource}
            />
            <div className="workspace">
              <div className="column-main">
                <NewMessageForm onSubmit={handleSubmit} health={health} prefill={prefill} onPrefillUsed={() => setPrefill('')} />
                <TriageQueue items={allItems} selectedId={selectedId} onSelect={setSelectedId} />
              </div>
              <aside className="column-side">
                <DetailPanel item={selected} onClose={() => setSelectedId(null)} onAsk={(q) => { navigate('ask'); handleAsk(q); }} health={health} />
              </aside>
            </div>
          </>
        )}
        {view === 'ask' && (
          <AskView
            history={askHistory}
            activeId={activeAskId}
            onAsk={handleAsk}
            onSelect={setActiveAskId}
            onSendToTriage={sendToTriage}
            health={health}
          />
        )}
        {view === 'knowledge' && <KnowledgeBase health={health} />}
      </main>
      <Footnote />
    </div>
  );
}
