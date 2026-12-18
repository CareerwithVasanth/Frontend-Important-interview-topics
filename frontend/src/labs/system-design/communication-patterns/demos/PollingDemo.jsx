import { useState } from 'react';
import { useEventLog } from '../../../storage/useEventLog.js';
import { seconds } from '../api.js';
import { POLLING } from '../codeSamples.js';
import { PatternLayout, TickerCard, Timeline, WireStats } from '../components.jsx';
import { useNow } from '../useNow.js';
import { usePolling } from '../transports.js';
import { useWire } from '../useWire.js';

function Countdown({ nextAt }) {
  const now = useNow(100);
  if (!nextAt) return null;
  return <span className="muted small">next request in {seconds(Math.max(0, nextAt - now))}</span>;
}

export function PollingDemo() {
  const log = useEventLog();
  const [wire, recorder] = useWire(log.add);
  const [running, setRunning] = useState(false);
  const [intervalMs, setIntervalMs] = useState(2000);
  const [pauseWhenHidden, setPauseWhenHidden] = useState(false);
  const { nextAt } = usePolling(recorder, { running, intervalMs, pauseWhenHidden });

  const s = wire.stats;
  const wastePct = s.messages ? Math.round((s.wasted / s.messages) * 100) : 0;

  return (
    <PatternLayout
      title="2️⃣ Polling"
      how={<p>Request–response on a timer: the client keeps asking <i>“anything new?”</i> every N seconds. No server changes needed. The catch is the trade-off: poll often and most answers are <b>“no”</b>, poll rarely and updates arrive <b>late</b>.</p>}
      flow={'Client ── GET ──▶ Server   ◀── same price (wasted)\n   … wait N seconds …\nClient ── GET ──▶ Server   ◀── same price (wasted)\n   … wait N seconds …\nClient ── GET ──▶ Server   ◀── NEW price ✅'}
      bestFor={['Simple dashboards, job / build status, “is my export ready?”', 'When the server or infrastructure cannot push (plain REST, serverless)', 'When a few seconds of delay is fine']}
      watchOut={['Many requests return nothing new: server load grows with users × frequency', 'Average delay ≈ half the interval; fast changes between polls are never seen', 'Use setTimeout after each response, not setInterval, so slow responses never overlap']}
      steps={[
        <>Click <b>Start polling</b> at 2s. Watch the steady rhythm of bars on the timeline: most are grey (<b>nothing new</b>).</>,
        <>Click <b>🚀 Change the price now</b> right after a poll: the red bar shows you only find out at the <b>next</b> tick.</>,
        <>Click <b>🚀</b> 3 times quickly: <b>“Versions you never saw”</b> goes up. Polling only sees the latest value.</>,
        <>Switch to <b>10s</b>: fewer wasted requests, but a much longer delay. Switch to <b>0.5s</b>: almost instant, but count the wasted requests.</>,
        <>Tick <b>Pause when tab is hidden</b>, switch to another tab for 10s and come back: the log shows the skipped polls.</>,
      ]}
      devtools={<>Network → Fetch/XHR fills up with identical <code>ticker</code> rows. Compare the response bodies: most are byte-for-byte the same.</>}
      log={log}
      logEmpty="Click “Start polling”."
      code={POLLING}
    >
      <section className="card stack" style={{ gap: '0.5rem' }}>
        <h3 style={{ margin: 0 }}>📱 This page (the client)</h3>
        <TickerCard wire={wire} />
        <div className="row">
          <button onClick={() => setRunning((r) => !r)}>{running ? '⏹️ Stop polling' : '▶️ Start polling'}</button>
          <label>
            Every
            <select value={intervalMs} onChange={(e) => setIntervalMs(Number(e.target.value))}>
              <option value={500}>0.5s</option>
              <option value={2000}>2s</option>
              <option value={5000}>5s</option>
              <option value={10000}>10s</option>
            </select>
          </label>
          <label><input type="checkbox" checked={pauseWhenHidden} onChange={(e) => setPauseWhenHidden(e.target.checked)} /> Pause when tab is hidden</label>
          {running && <Countdown nextAt={nextAt} />}
          <button className="secondary" onClick={recorder.reset}>Reset stats</button>
        </div>
        <Timeline wire={wire} />
        <WireStats wire={wire} only={['requests', 'fresh', 'wasted', 'missed', 'delay', 'bytes']} />
        {s.messages >= 5 && (
          <p className={wastePct > 50 ? 'warn' : 'muted small'}>
            {wastePct}% of your requests came back with nothing new. Imagine 100,000 users polling every {seconds(intervalMs)}:{' '}
            that is <b>{Math.round(100_000 / (intervalMs / 1000)).toLocaleString()} requests/second</b>, mostly answering “no”.
          </p>
        )}
      </section>
    </PatternLayout>
  );
}
