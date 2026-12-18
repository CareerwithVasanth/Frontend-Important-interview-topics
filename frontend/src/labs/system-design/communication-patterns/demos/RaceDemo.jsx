import { useState } from 'react';
import { seconds } from '../api.js';
import { avgDelay, ServerControls, TickerCard, Timeline } from '../components.jsx';
import { useEventSource, useLongPolling, usePolling, useRequestResponse, useWebSocket } from '../transports.js';
import { useWire } from '../useWire.js';

function Lane({ title, wire, recorder, children }) {
  const s = wire.stats;
  const avg = avgDelay(s);
  return (
    <div className="race-lane">
      <div className="race-head">
        <b>{title}</b>
        <TickerCard wire={wire} compact />
        {children}
      </div>
      <Timeline wire={wire} compact />
      <div className="race-stats small">
        <span title="HTTP requests or connections opened">📤 {s.requests}</span>
        <span title="Responses / messages that brought a new price">✅ {s.fresh}</span>
        <span title="Responses with nothing new">🗑️ {s.wasted}</span>
        <span title="Versions this client never saw">🙈 {s.missed}</span>
        <span title="Average time from server change to this client">⏱️ {avg === null ? '–' : seconds(avg)}</span>
        <button className="link" style={{ color: 'var(--muted)' }} onClick={recorder.reset} title="Reset this lane">↺</button>
      </div>
    </div>
  );
}

export function RaceDemo() {
  const [running, setRunning] = useState(false);
  const [pollMs, setPollMs] = useState(3000);

  const [rrWire, rr] = useWire();
  const [pollWire, poll] = useWire();
  const [lpWire, lp] = useWire();
  const [sseWire, sse] = useWire();
  const [wsWire, ws] = useWire();

  const { fetchOnce } = useRequestResponse(rr);
  usePolling(poll, { running, intervalMs: pollMs });
  useLongPolling(lp, { running, timeoutMs: 25_000 });
  useEventSource(sse, { connected: running });
  useWebSocket(ws, { connected: running, autoReconnect: true });

  const resetAll = () => [rr, poll, lp, sse, ws].forEach((r) => r.reset());

  return (
    <div className="stack">
      <section className="lesson" style={{ marginBottom: 0 }}>
        <b>🏁 The race: five clients, one server</b>
        <ol className="steps">
          <li>Click <b>Start all</b>. Polling, long polling, SSE and WebSockets all start watching the same price.</li>
          <li>Click <b>🚀 Change the price now</b> a few times. The ◆ marks the change, the red bar is how long each client took to find out.</li>
          <li>Request–response only updates when you click <b>Fetch</b>. Polling is late by up to {seconds(pollMs)}. The other three are near-instant.</li>
          <li>Click 🚀 three times fast: polling misses versions (🙈), the push-based patterns see all of them.</li>
          <li>Turn auto-change off and wait 30s: count 📤 and 🗑️. Polling keeps working for nothing; the others stay quiet.</li>
        </ol>
      </section>

      <ServerControls />

      <section className="card stack" style={{ gap: '0.5rem' }}>
        <div className="row">
          <button onClick={() => setRunning((r) => !r)}>{running ? '⏹️ Stop all' : '▶️ Start all'}</button>
          <label>
            Poll every
            <select value={pollMs} onChange={(e) => setPollMs(Number(e.target.value))}>
              <option value={1000}>1s</option>
              <option value={3000}>3s</option>
              <option value={10000}>10s</option>
            </select>
          </label>
          <button className="secondary" onClick={resetAll}>Reset all stats</button>
          <span className="muted small">📤 requests/connections · ✅ new data · 🗑️ wasted · 🙈 missed versions · ⏱️ avg delay</span>
        </div>

        <Lane title="1️⃣ Request–response" wire={rrWire} recorder={rr}>
          <button className="secondary" onClick={() => fetchOnce()}>📤 Fetch</button>
        </Lane>
        <Lane title={`2️⃣ Polling (${seconds(pollMs)})`} wire={pollWire} recorder={poll} />
        <Lane title="3️⃣ Long polling" wire={lpWire} recorder={lp} />
        <Lane title="4️⃣ SSE" wire={sseWire} recorder={sse} />
        <Lane title="5️⃣ WebSocket" wire={wsWire} recorder={ws} />
        <div className="tl-axis muted small" style={{ marginLeft: 0 }}>Each timeline shows the last 30 seconds, “now” on the right.</div>
      </section>
    </div>
  );
}
