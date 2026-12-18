import { Fragment, useCallback, useEffect, useState } from 'react';
import { EventLog } from '../../storage/EventLog.jsx';
import { formatPrice, getJson, postJson, seconds } from './api.js';

const CODE_STYLE = { whiteSpace: 'pre', wordBreak: 'normal', overflowX: 'auto' };

export function useNow(intervalMs = 250) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}

/* ------------------------------------------------------------------ */
/* Server panel: change the data, toggle auto-publish                  */
/* ------------------------------------------------------------------ */
export function ServerControls() {
  const [state, setState] = useState({ auto: null, connections: null, last: null, error: null, busy: false });

  // This panel itself is plain request–response: it only knows what it asked for.
  const refresh = useCallback(async () => {
    try {
      const data = await getJson('/control');
      setState((s) => ({ ...s, auto: data.auto, connections: data.connections, error: null }));
    } catch {
      setState((s) => ({ ...s, error: 'Backend not reachable. Start everything with npm run dev (API on :4000).' }));
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  async function publish() {
    setState((s) => ({ ...s, busy: true }));
    try {
      const data = await postJson('/publish');
      setState((s) => ({ ...s, last: data.ticker, connections: data.connections, error: null, busy: false }));
    } catch (error) {
      setState((s) => ({ ...s, error: error.message, busy: false }));
    }
  }

  async function toggleAuto(enabled) {
    const data = await postJson('/auto', { enabled }).catch(() => null);
    if (data) setState((s) => ({ ...s, auto: data.auto }));
  }

  const c = state.connections;
  return (
    <section className="card server-panel">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h3 style={{ margin: 0 }}>🖥️ The server <span className="muted small">(one shared price for every tab and every pattern)</span></h3>
        <button className="secondary" onClick={refresh} title="Refresh connection counts">↻ Refresh</button>
      </div>
      <div className="row" style={{ marginTop: '0.5rem' }}>
        <button onClick={publish} disabled={state.busy}>🚀 Change the price now</button>
        <label title="Affects every open tab">
          <input type="checkbox" checked={Boolean(state.auto)} disabled={state.auto === null} onChange={(e) => toggleAuto(e.target.checked)} />
          Auto-change every 3–8s
        </label>
      </div>
      {state.last && (
        <p className="small" style={{ margin: '0.5rem 0 0' }}>
          You published <b>v{state.last.version}</b> ({formatPrice(state.last.price)}) at {new Date(state.last.publishedAt).toLocaleTimeString()}.
          {' '}When does this page find out?
        </p>
      )}
      {c && (
        <p className="muted small" style={{ margin: '0.35rem 0 0' }}>
          Held open on the server right now: <b>{c.longPolls}</b> long-poll request(s) · <b>{c.sseStreams}</b> SSE stream(s) ·{' '}
          <b>{c.webSockets}</b> WebSocket(s)
        </p>
      )}
      {state.error && <p className="warn">{state.error}</p>}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* What the client currently believes the price is                     */
/* ------------------------------------------------------------------ */
export function TickerCard({ wire, compact = false }) {
  const now = useNow(500);
  const { ticker, receivedAt } = wire;
  if (!ticker) {
    return <div className={`ticker ${compact ? 'compact' : ''}`}><span className="muted">No data yet</span></div>;
  }
  const up = ticker.change >= 0;
  return (
    <div className={`ticker ${compact ? 'compact' : ''}`}>
      <div className="row" style={{ gap: '0.75rem', alignItems: 'baseline' }}>
        <span className="ticker-symbol">{ticker.symbol}</span>
        <span key={ticker.version} className="ticker-price flash">{formatPrice(ticker.price)}</span>
        <span className={up ? 'up' : 'down'}>{up ? '▲' : '▼'} {Math.abs(ticker.change).toFixed(2)} ({ticker.changePct}%)</span>
        <span className="badge neutral">v{ticker.version}</span>
      </div>
      {!compact && (
        <div className="muted small">
          Received {seconds(now - receivedAt)} ago. The server published this version {seconds(now - ticker.publishedAt)} ago
          {ticker.source === 'manual' ? ' (by a click)' : ''}.
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Counters                                                            */
/* ------------------------------------------------------------------ */
export function avgDelay(stats) {
  return stats.fresh ? stats.totalDelay / stats.fresh : null;
}

export function WireStats({ wire, requestsLabel = 'HTTP requests sent', only }) {
  const s = wire.stats;
  const avg = avgDelay(s);
  const items = [
    ['requests', requestsLabel, s.requests],
    ['messages', 'Responses / messages received', s.messages],
    ['fresh', 'Brought a new price', s.fresh],
    ['wasted', 'Wasted (nothing new)', s.wasted],
    ['missed', 'Versions you never saw', s.missed],
    ['delay', 'Avg delay: server change → you', avg === null ? '–' : seconds(avg)],
    ['bytes', 'Payload received', `${(s.bytes / 1024).toFixed(1)} KB`],
  ].filter(([key]) => !only || only.includes(key));

  return (
    <div className="timers">
      {items.map(([key, label, value]) => (
        <div key={key} className={`timer ${key === 'wasted' && s.wasted ? 'timer-warn' : ''}`}>
          <span className="muted small">{label}</span>
          <b>{value}</b>
        </div>
      ))}
    </div>
  );
}

export function StatusBadge({ readyState, names, okState = 1 }) {
  const name = names[readyState] ?? '–';
  const tone = readyState === okState ? 'ok' : readyState === 0 ? 'neutral' : 'err';
  return <span className={`badge ${tone}`}>{readyState} · {name}</span>;
}

/* ------------------------------------------------------------------ */
/* Timeline: every request / connection drawn against time             */
/* ------------------------------------------------------------------ */
const pct = (value) => `${Math.min(Math.max(value, 0), 100)}%`;

export function Timeline({ wire, windowMs = 30_000, compact = false }) {
  const now = useNow(200);
  const start = now - windowMs;
  const x = (t) => ((t - start) / windowMs) * 100;

  return (
    <div className={`timeline ${compact ? 'compact' : ''}`}>
      {!compact && <div className="tl-label">◆ Server changed the price · <span className="tl-legend-delay" /> time until this page found out</div>}
      <div className="tl-lane tl-server">
        {wire.updates.filter((u) => u.receivedAt >= start).map((u) => (
          <Fragment key={u.version}>
            <span
              className="tl-delay"
              style={{ left: pct(x(u.publishedAt)), width: pct(x(u.receivedAt) - Math.max(x(u.publishedAt), 0)) }}
              title={`v${u.version}: found out ${seconds(u.receivedAt - u.publishedAt)} after the change`}
            />
            {u.publishedAt >= start && <span className="tl-publish" style={{ left: pct(x(u.publishedAt)) }}>◆</span>}
          </Fragment>
        ))}
      </div>
      {!compact && <div className="tl-label">This page ⇄ server: bars are open requests / connections, dots are messages</div>}
      <div className="tl-lane tl-wire">
        {wire.spans.filter((s) => (s.end ?? now) >= start).map((s) => (
          <span
            key={s.id}
            className={`tl-span ${s.end === null ? 'pending' : s.status}`}
            style={{ left: pct(x(s.start)), width: pct(x(s.end ?? now) - Math.max(x(s.start), 0)) }}
            title={`${s.status} · ${seconds((s.end ?? now) - s.start)}`}
          />
        ))}
        {wire.arrivals.filter((a) => a.t >= start).map((a, i) => (
          <span key={`a${i}-${a.t}`} className={`tl-dot ${a.kind}`} style={{ left: pct(x(a.t)) }} />
        ))}
        {wire.sends.filter((s) => s.t >= start).map((s, i) => (
          <span key={`s${i}-${s.t}`} className="tl-send" style={{ left: pct(x(s.t)) }}>▲</span>
        ))}
      </div>
      <div className="tl-axis">
        {Array.from({ length: windowMs / 5000 + 1 }, (_, i) => windowMs / 1000 - i * 5).map((s) => (
          <span key={s}>{s === 0 ? 'now' : `-${s}s`}</span>
        ))}
      </div>
      {!compact && (
        <div className="tl-legend muted small">
          <span><i className="tl-swatch pending" /> waiting / open</span>
          <span><i className="tl-swatch fresh" /> got new data</span>
          <span><i className="tl-swatch stale" /> nothing new</span>
          <span><i className="tl-swatch timeout" /> timed out (204)</span>
          <span><i className="tl-swatch dropped" /> closed / dropped</span>
          <span><span className="tl-send-legend">▲</span> client sent a message</span>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Page layout shared by the five pattern tabs                         */
/* ------------------------------------------------------------------ */
export function PatternLayout({ title, how, flow, bestFor, watchOut, steps, log, logEmpty, children, code, devtools }) {
  return (
    <div className="stack">
      <section className="card">
        <h2>{title}</h2>
        {how}
        <div className="two-col" style={{ marginTop: '0.5rem' }}>
          <div>
            <h3>Flow</h3>
            <pre className="flow">{flow}</pre>
          </div>
          <div>
            <h3>✅ Best for</h3>
            <ul>{bestFor.map((item, i) => <li key={i}>{item}</li>)}</ul>
            <h3>⚠️ Watch out</h3>
            <ul>{watchOut.map((item, i) => <li key={i}>{item}</li>)}</ul>
          </div>
        </div>
      </section>

      <section className="lesson" style={{ marginBottom: 0 }}>
        <b>🧪 Try it yourself</b>
        <ol className="steps">{steps.map((step, i) => <li key={i}>{step}</li>)}</ol>
        {devtools && <p style={{ margin: 0 }}><b>🔍 In DevTools:</b> {devtools}</p>}
      </section>

      <div className="two-col">
        <div className="stack">
          <ServerControls />
          {children}
        </div>
        <div className="sticky">
          <EventLog title="What just happened" entries={log.entries} onClear={log.clear} empty={logEmpty} />
        </div>
      </div>

      <section className="card">
        <h2>The code</h2>
        <p className="muted small">Simplified versions of what this demo runs. The real files are in <code>backend/src/modules/communication-patterns/</code> and <code>transports.js</code>.</p>
        <div className="two-col">
          <div>
            <h3>🧑‍💻 Backend (Node.js + Express)</h3>
            <pre style={CODE_STYLE}>{code.backend}</pre>
          </div>
          <div>
            <h3>🧑‍💻 Frontend (browser)</h3>
            <pre style={CODE_STYLE}>{code.frontend}</pre>
          </div>
        </div>
        {code.react && (
          <>
            <h3 style={{ marginTop: '0.5rem' }}>⚛️ In React</h3>
            <pre style={CODE_STYLE}>{code.react}</pre>
          </>
        )}
      </section>
    </div>
  );
}
