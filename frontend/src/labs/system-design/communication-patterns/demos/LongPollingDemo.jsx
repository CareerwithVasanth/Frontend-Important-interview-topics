import { useState } from 'react';
import { useEventLog } from '../../../storage/useEventLog.js';
import { LONG_POLLING } from '../codeSamples.js';
import { PatternLayout, TickerCard, Timeline, WireStats } from '../components.jsx';
import { useLongPolling } from '../transports.js';
import { useWire } from '../useWire.js';

export function LongPollingDemo() {
  const log = useEventLog();
  const [wire, recorder] = useWire(log.add);
  const [running, setRunning] = useState(false);
  const [timeoutMs, setTimeoutMs] = useState(10_000);
  useLongPolling(recorder, { running, timeoutMs });

  return (
    <PatternLayout
      title="3️⃣ Long Polling"
      how={<p>The client asks, but the server <b>does not answer until it has something new</b> (or a timeout passes). As soon as a response arrives the client asks again. Updates arrive almost instantly, using only ordinary HTTP.</p>}
      flow={'Client ── GET ?since=v7 ──▶ Server   (server holds the request…)\n                               … price changes …\nClient ◀── 200 { v8 } ───────── Server   (answers immediately)\nClient ── GET ?since=v8 ──▶ Server   (asks again right away)\n         … 25s, nothing …\nClient ◀── 204 No Content ───── Server   (timeout: ask again)'}
      bestFor={['Near real-time updates where WebSockets / SSE are blocked (old proxies, corporate networks)', 'Notifications and chat fallbacks (Socket.IO and others fall back to it)', 'Low-frequency events that must arrive quickly']}
      watchOut={['Each waiting client holds a server connection (and memory) open', 'Send the version you have (?since=) or you can miss updates published between two requests', 'Needs a timeout (proxies kill idle requests ~30–60s) and backoff on errors']}
      steps={[
        <>Click <b>Start long polling</b>. One long blue bar appears and keeps growing: the request is <b>waiting on the server</b>.</>,
        <>Click <b>🚀 Change the price now</b>: the bar ends <b>instantly</b> with new data, and a new one starts right away. Compare the delay with polling.</>,
        <>Turn <b>Auto-change off</b> and wait for the timeout: the server answers <b>204 No Content</b> and the client simply asks again.</>,
        <>Watch “Held open on the server” in the server panel (click ↻): the server is holding your request.</>,
        <>Stop the backend (Ctrl+C) while it is running: the retries back off 1s, 2s, 4s… instead of hammering the server.</>,
      ]}
      devtools={<>Network: the <code>long-poll</code> row stays <b>(pending)</b> until you click 🚀. Timing → “Waiting for server response” equals how long the server held it.</>}
      log={log}
      logEmpty="Click “Start long polling”."
      code={LONG_POLLING}
    >
      <section className="card stack" style={{ gap: '0.5rem' }}>
        <h3 style={{ margin: 0 }}>📱 This page (the client)</h3>
        <TickerCard wire={wire} />
        <div className="row">
          <button onClick={() => setRunning((r) => !r)}>{running ? '⏹️ Stop long polling' : '▶️ Start long polling'}</button>
          <label>
            Server timeout
            <select value={timeoutMs} onChange={(e) => setTimeoutMs(Number(e.target.value))}>
              <option value={5000}>5s</option>
              <option value={10000}>10s</option>
              <option value={25000}>25s (typical)</option>
            </select>
          </label>
          {running && <span className="row muted small"><span className="spinner" /> a request is waiting on the server</span>}
          <button className="secondary" onClick={recorder.reset}>Reset stats</button>
        </div>
        <Timeline wire={wire} />
        <WireStats wire={wire} only={['requests', 'fresh', 'wasted', 'missed', 'delay']} />
      </section>
    </PatternLayout>
  );
}
