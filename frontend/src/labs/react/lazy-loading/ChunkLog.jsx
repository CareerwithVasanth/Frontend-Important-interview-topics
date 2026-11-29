import { chunkLog, useChunkLog } from './chunkTracker.js';

const DELAYS = [0, 500, 1000, 2000, 3000];

export function ChunkLog() {
  const { entries, delayMs } = useChunkLog();
  return (
    <section className="card">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h2>📦 Chunk log</h2>
        <button className="secondary" onClick={chunkLog.clear}>Clear</button>
      </div>
      <div className="warn">
        <label>
          Simulated network delay
          <select value={delayMs} onChange={(e) => chunkLog.setDelay(Number(e.target.value))}>
            {DELAYS.map((ms) => <option key={ms} value={ms}>{ms === 0 ? 'none (real speed)' : `${ms} ms`}</option>)}
          </select>
        </label>
        <div className="small" style={{ marginTop: '0.25rem' }}>
          This delay is <b>fake</b>: localhost is too fast to see a Suspense fallback. The real <code>import()</code> still
          starts immediately, so the request shows up in the Network tab right away, and the delay only holds the result back.
        </div>
      </div>
      {entries.length === 0 && (
        <p className="muted small" style={{ marginTop: '0.5rem' }}>
          Nothing loaded since you cleared the log. A silent log while you navigate means: no new chunk was requested.
        </p>
      )}
      <ol className="event-log">
        {entries.map((e) => (
          <li key={e.id}>
            <span className="event-icon">{e.icon}</span>
            <span>
              <span className="muted">{e.at}</span> {e.text}
            </span>
          </li>
        ))}
      </ol>
      <p className="muted small" style={{ marginTop: '0.5rem' }}>
        Times are seconds since this page loaded, the same clock as the Network waterfall. Clearing the log does not unload
        anything. <b>Reload the page</b> to empty the module cache and start over.
      </p>
    </section>
  );
}
