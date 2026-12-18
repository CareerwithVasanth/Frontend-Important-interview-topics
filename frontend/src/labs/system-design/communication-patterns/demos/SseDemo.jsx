import { useCallback, useState } from 'react';
import { useEventLog } from '../../../storage/useEventLog.js';
import { postJson } from '../api.js';
import { SSE } from '../codeSamples.js';
import { PatternLayout, StatusBadge, TickerCard, Timeline, WireStats } from '../components.jsx';
import { READY_STATE_SSE, useEventSource } from '../transports.js';
import { useWire } from '../useWire.js';

let toastId = 1;

export function SseDemo() {
  const log = useEventLog();
  const [wire, recorder] = useWire(log.add);
  const [connected, setConnected] = useState(false);
  const [toasts, setToasts] = useState([]);
  const [message, setMessage] = useState('Deploy finished 🚀');

  const onNotification = useCallback((data) => {
    const id = toastId++;
    setToasts((prev) => [...prev, { id, text: data.text }].slice(-3));
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 5000);
  }, []);

  const { readyState, frames } = useEventSource(recorder, { connected, onNotification });

  async function drop(publishWhileDown) {
    const data = await postJson('/events/drop', { publishWhileDown }).catch((e) => ({ error: e.message }));
    if (data.error) return log.add('❌', data.error);
    log.add('💥', `Server ended ${data.dropped} stream(s)${data.published ? ` and published ${data.published} update(s) while you were disconnected (now v${data.version})` : ''}`);
  }

  async function notify() {
    const data = await postJson('/events/notify', { text: message }).catch(() => null);
    if (data) log.add('🖥️', `Server sent a "notification" event to ${data.delivered} open stream(s)`);
  }

  return (
    <PatternLayout
      title="4️⃣ Server-Sent Events (SSE)"
      how={<p>The client opens <b>one</b> HTTP request that the server never finishes. The server keeps writing small text events into it whenever it wants. One-way (server → client), plain HTTP, and the browser’s <code>EventSource</code> handles <b>reconnection and resuming</b> for you.</p>}
      flow={'Client ── GET /api/events ──▶ Server   (Accept: text/event-stream)\nClient ◀── 200, headers ────── Server   (response never ends)\nClient ◀── id: 8  data: {…} ── Server   (price changed)\nClient ◀── event: notification Server\nClient ◀── id: 9  data: {…} ── Server   …'}
      bestFor={['Live feeds, notifications, stock tickers, sports scores', 'Streaming AI responses token by token (ChatGPT-style)', 'Progress of long jobs, logs, dashboards']}
      watchOut={['Server → client only: the client still uses normal fetch() to send', 'EventSource is GET-only and cannot set headers like Authorization (use cookies, or fetch() + ReadableStream)', 'HTTP/1.1 allows ~6 connections per domain across all tabs: use HTTP/2']}
      steps={[
        <>Click <b>Connect</b>. One bar starts on the timeline and <b>never ends</b>: every update after that is a dot on the same bar, no new requests.</>,
        <>Click <b>🚀 Change the price now</b>: the new price arrives instantly on the open stream.</>,
        <>Click <b>Send a notification</b>: a <b>named event</b> (<code>event: notification</code>) shows up as a toast. It never reaches <code>onmessage</code>.</>,
        <>Click <b>Drop & publish 2 while down</b>. The browser reconnects <b>by itself</b> after 3s, sends <code>Last-Event-ID</code>, and the server <b>replays</b> the 2 missed updates (⏪ in the log).</>,
        <>Open this page in a second tab and click 🚀: both tabs update at the same time.</>,
      ]}
      devtools={<>Network → click the <code>events</code> row → <b>EventStream</b> tab: every event with its id, type and data. Headers show <code>Content-Type: text/event-stream</code>, and after a drop the new request has a <code>Last-Event-ID</code> header.</>}
      log={log}
      logEmpty="Click “Connect”."
      code={SSE}
    >
      <section className="card stack" style={{ gap: '0.5rem' }}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h3 style={{ margin: 0 }}>📱 This page (the client)</h3>
          <span className="small">readyState <StatusBadge readyState={readyState} names={READY_STATE_SSE} /></span>
        </div>
        <TickerCard wire={wire} />
        <div className="row">
          <button onClick={() => setConnected((c) => !c)}>{connected ? '⏹️ Close (es.close())' : '🔌 Connect'}</button>
          <button className="secondary" onClick={() => drop(0)} disabled={!connected}>💥 Drop connection</button>
          <button className="secondary" onClick={() => drop(2)} disabled={!connected}>💥 Drop & publish 2 while down</button>
          <button className="secondary" onClick={recorder.reset}>Reset stats</button>
        </div>
        <div className="row">
          <input value={message} onChange={(e) => setMessage(e.target.value)} style={{ flex: 1, minWidth: 180 }} />
          <button className="secondary" onClick={notify} disabled={!connected}>🔔 Send a notification</button>
        </div>
        <Timeline wire={wire} />
        <WireStats wire={wire} requestsLabel="HTTP connections opened" only={['requests', 'messages', 'fresh', 'missed', 'delay']} />
        <details>
          <summary className="small">📜 Raw event stream (exactly what the server wrote)</summary>
          <pre className="frames">
            {frames.length === 0 ? 'Nothing yet.' : frames.map((f) => `${f.id ? `id: ${f.id}\n` : ''}${f.event !== 'message' ? `event: ${f.event}\n` : ''}data: ${f.data}\n`).join('\n')}
          </pre>
        </details>
      </section>

      <div className="toasts">
        {toasts.map((t) => <div key={t.id} className="toast">🔔 {t.text}</div>)}
      </div>
    </PatternLayout>
  );
}
