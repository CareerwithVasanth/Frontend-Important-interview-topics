import { useState } from 'react';
import { useEventLog } from '../../../storage/useEventLog.js';
import { REQUEST_RESPONSE } from '../codeSamples.js';
import { PatternLayout, TickerCard, Timeline, WireStats } from '../components.jsx';
import { useRequestResponse } from '../transports.js';
import { useWire } from '../useWire.js';

export function RequestResponseDemo() {
  const log = useEventLog();
  const [wire, recorder] = useWire(log.add);
  const { fetchOnce, pending } = useRequestResponse(recorder);
  const [delay, setDelay] = useState(0);

  return (
    <PatternLayout
      title="1️⃣ Request–Response (traditional HTTP)"
      how={<p>The client asks, the server answers <b>once</b>, and the exchange is over. The server can never tell the client that something changed: the client only learns about it the next time it asks.</p>}
      flow={'Client ── GET /api/ticker ──▶ Server\nClient ◀── 200 { price } ──── Server\n(done: the server cannot talk to you any more)'}
      bestFor={['Page loads, forms and CRUD APIs', 'Data that rarely changes, or only changes because of the user', 'Anything cacheable (CDN, HTTP cache)']}
      watchOut={['The page shows stale data as soon as the server changes', 'Every update needs the user (or code) to ask again']}
      steps={[
        <>Click <b>Fetch price</b>. One bar appears on the timeline: a request that starts and ends.</>,
        <>Click <b>🚀 Change the price now</b> on the server panel. Nothing happens on this page: the price card is now <b>stale</b>.</>,
        <>Click <b>Fetch price</b> again: only now do you see the new version. The red bar on the timeline shows how long you were out of date.</>,
        <>Set the server delay to 3s and click a few times quickly: each request stays <b>pending</b> until the server answers.</>,
      ]}
      devtools={<>Network → Fetch/XHR: one <code>ticker</code> row per click, each with a normal <b>200</b>. Click a row → Timing to see “Waiting for server response”.</>}
      log={log}
      logEmpty="Click “Fetch price”."
      code={REQUEST_RESPONSE}
    >
      <section className="card stack" style={{ gap: '0.5rem' }}>
        <h3 style={{ margin: 0 }}>📱 This page (the client)</h3>
        <TickerCard wire={wire} />
        <div className="row">
          <button onClick={() => fetchOnce(delay)}>📤 Fetch price</button>
          <label>
            Server delay
            <select value={delay} onChange={(e) => setDelay(Number(e.target.value))}>
              <option value={0}>none</option>
              <option value={1000}>1s</option>
              <option value={3000}>3s (slow server)</option>
            </select>
          </label>
          {pending > 0 && <span className="row muted small"><span className="spinner" /> {pending} pending</span>}
          <button className="secondary" onClick={recorder.reset}>Reset stats</button>
        </div>
        <Timeline wire={wire} />
        <WireStats wire={wire} only={['requests', 'fresh', 'wasted', 'missed', 'delay']} />
      </section>
    </PatternLayout>
  );
}
