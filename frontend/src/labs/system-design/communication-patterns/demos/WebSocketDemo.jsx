import { useEffect, useRef, useState } from 'react';
import { useEventLog } from '../../../storage/useEventLog.js';
import { postJson, seconds } from '../api.js';
import { WEBSOCKETS } from '../codeSamples.js';
import { PatternLayout, StatusBadge, TickerCard, Timeline, WireStats } from '../components.jsx';
import { useNow } from '../useNow.js';
import { READY_STATE_WS, useWebSocket } from '../transports.js';
import { useWire } from '../useWire.js';

function ReconnectCountdown({ at }) {
  const now = useNow(100);
  if (!at) return null;
  return <span className="muted small">🔁 reconnecting in {seconds(Math.max(0, at - now))}</span>;
}

export function WebSocketDemo() {
  const log = useEventLog();
  const [wire, recorder] = useWire(log.add);
  const [connected, setConnected] = useState(false);
  const [autoReconnect, setAutoReconnect] = useState(true);
  const [name, setName] = useState('');
  const [draft, setDraft] = useState('');
  const ws = useWebSocket(recorder, { connected, autoReconnect, name });
  const chatEnd = useRef(null);
  const open = ws.readyState === 1;

  useEffect(() => { chatEnd.current?.scrollIntoView({ block: 'nearest' }); }, [ws.chat.length]);

  async function dropAll() {
    const data = await postJson('/ws/drop').catch(() => null);
    if (data) log.add('💥', `Server closed ${data.dropped} socket(s) with code 1012 (service restart)`);
  }

  function submit(e) {
    e.preventDefault();
    if (draft.trim() && ws.sendChat(draft.trim())) setDraft('');
  }

  const closedByServer = !open && connected && ws.info.lastClose && !autoReconnect;

  return (
    <PatternLayout
      title="5️⃣ WebSockets (full duplex)"
      how={<p>One HTTP request is <b>upgraded</b> into a persistent, two-way socket. After that there are no more requests and responses: <b>either side can send a message at any time</b>, with only a few bytes of framing per message.</p>}
      flow={'Client ── GET /ws  Upgrade: websocket ──▶ Server\nClient ◀── 101 Switching Protocols ────── Server\nClient ⇄ Server   (messages both ways, any time)\nClient ── { type: "chat" } ──▶\n       ◀── { type: "tick" } ──\n       ◀── { type: "chat" } ── (from another user)'}
      bestFor={['Chat and messaging', 'Multiplayer games, live cursors, collaborative editing', 'Anything where the client also sends frequently, with low latency']}
      watchOut={['No automatic reconnect: you write backoff, resync and message buffering yourself', 'Stateful connections are harder to scale (sticky sessions, pub/sub between servers)', 'Not covered by CORS: the server must check the Origin header', 'No HTTP caching, status codes or headers per message: you design the protocol']}
      steps={[
        <>Click <b>Connect</b>. A single bar starts and stays open. Prices pushed by the server appear as dots on it.</>,
        <>Open this page in a <b>second tab</b> (or another browser), connect there too, and chat: messages travel <b>both ways</b> on the same socket (▲ = you sent).</>,
        <>Click <b>Ping</b>: the round trip on an open socket is usually a few ms, with no HTTP headers at all.</>,
        <>Turn <b>Auto-reconnect off</b>, then <b>💥 Server restart</b>: the socket stays CLOSED. Unlike SSE, the browser does <b>not</b> reconnect on its own.</>,
        <>Turn <b>Auto-reconnect on</b> and restart again: our own code reconnects with exponential backoff + jitter.</>,
      ]}
      devtools={<>Network → <b>WS</b> filter → click <code>ws</code> → <b>Messages</b>: green ⬆ are sent, white ⬇ are received. Headers show <b>101 Switching Protocols</b> with <code>Upgrade: websocket</code>.</>}
      log={log}
      logEmpty="Click “Connect”."
      code={WEBSOCKETS}
    >
      <section className="card stack" style={{ gap: '0.5rem' }}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h3 style={{ margin: 0 }}>📱 This page (the client){ws.info.id && open ? ` · you are #${ws.info.id}` : ''}</h3>
          <span className="small">readyState <StatusBadge readyState={ws.readyState} names={READY_STATE_WS} /></span>
        </div>
        <TickerCard wire={wire} />
        <div className="row">
          <button onClick={() => setConnected((c) => !c)}>{connected ? '⏹️ Disconnect' : '🔌 Connect'}</button>
          <button className="secondary" onClick={ws.ping} disabled={!open}>🏓 Ping</button>
          <button className="secondary" onClick={dropAll} disabled={!open}>💥 Server restart</button>
          <label><input type="checkbox" checked={autoReconnect} onChange={(e) => setAutoReconnect(e.target.checked)} /> Auto-reconnect (our code)</label>
          <button className="secondary" onClick={recorder.reset}>Reset stats</button>
        </div>
        <div className="row small muted">
          {open && <span>👥 {ws.info.online} online</span>}
          {ws.info.rtt !== null && <span>🏓 last round trip {ws.info.rtt}ms</span>}
          {ws.info.lastClose && <span>last close code <code>{ws.info.lastClose.code}</code>{ws.info.lastClose.reason ? ` (${ws.info.lastClose.reason})` : ''}</span>}
          <ReconnectCountdown at={ws.info.reconnectAt} />
        </div>
        {closedByServer && (
          <p className="warn">
            The server closed the socket and nothing is reconnecting. <button className="secondary" onClick={ws.reconnect}>Reconnect manually</button>
          </p>
        )}

        <div className="chat">
          <div className="chat-log">
            {ws.chat.length === 0 && <p className="muted small" style={{ padding: '0.5rem' }}>No messages yet. Open a second tab to chat with yourself.</p>}
            {ws.chat.map((m, i) => (
              <div key={i} className={`chat-msg ${m.fromId === ws.info.id ? 'mine' : ''}`}>
                <span className="muted small">{m.from}</span>
                <span>{m.text}</span>
              </div>
            ))}
            <div ref={chatEnd} />
          </div>
          <form className="row" onSubmit={submit} style={{ padding: '0.5rem' }}>
            <input placeholder="Your name" value={name} onChange={(e) => setName(e.target.value)} onBlur={() => open && name.trim() && ws.rename(name.trim())} style={{ width: 110 }} />
            <input placeholder={open ? 'Type a message…' : 'Connect first'} value={draft} onChange={(e) => setDraft(e.target.value)} disabled={!open} style={{ flex: 1, minWidth: 140 }} />
            <button disabled={!open || !draft.trim()}>Send</button>
          </form>
        </div>

        <Timeline wire={wire} />
        <WireStats wire={wire} requestsLabel="Connections opened" only={['requests', 'messages', 'fresh', 'delay', 'bytes']} />
      </section>
    </PatternLayout>
  );
}
