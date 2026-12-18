import { Link, Navigate, NavLink, Route, Routes } from 'react-router';
import { LongPollingDemo } from './demos/LongPollingDemo.jsx';
import { PollingDemo } from './demos/PollingDemo.jsx';
import { RaceDemo } from './demos/RaceDemo.jsx';
import { RequestResponseDemo } from './demos/RequestResponseDemo.jsx';
import { SseDemo } from './demos/SseDemo.jsx';
import { WebSocketDemo } from './demos/WebSocketDemo.jsx';

const BASE = '/system-design/communication-patterns';

const PATTERNS = [
  { path: 'request-response', title: '1️⃣ Request–Response', blurb: 'Ask once, get one answer. The server can never tell you something changed.', Component: RequestResponseDemo },
  { path: 'polling', title: '2️⃣ Polling', blurb: 'Ask again every N seconds. Simple, but mostly wasted requests and always a bit late.', Component: PollingDemo },
  { path: 'long-polling', title: '3️⃣ Long Polling', blurb: 'The server holds your request until there is news. Near real-time with plain HTTP.', Component: LongPollingDemo },
  { path: 'sse', title: '4️⃣ Server-Sent Events', blurb: 'One request the server never finishes, streaming events to you. Auto-reconnect and resume built in.', Component: SseDemo },
  { path: 'websockets', title: '5️⃣ WebSockets', blurb: 'A two-way socket: both sides send whenever they want. Chat with another tab.', Component: WebSocketDemo },
  { path: 'race', title: '🏁 Race them all', blurb: 'All five side by side against the same server. See who finds out first, and at what cost.', Component: RaceDemo },
];

const COMPARISON = [
  ['Request–Response', 'Client → Server', 'Only when you ask', 'New request each time', '✅', 'Very low', 'CRUD APIs, forms, page loads'],
  ['Polling', 'Client → Server', '⚠️ Up to one interval late', 'New request every N s', '✅', 'Low', 'Build status, simple dashboards'],
  ['Long Polling', 'Mostly server → client', '✅ Near real-time', 'One held request at a time', '✅', 'Medium', 'Fallback when push is blocked'],
  ['SSE', 'Server → Client', '✅ Real-time', 'One long-lived HTTP response', '✅ (text/event-stream)', 'Low', 'Notifications, feeds, AI token streaming'],
  ['WebSockets', 'Two-way', '✅ Real-time, lowest latency', 'One upgraded TCP socket', '❌ Own protocol after 101', 'High', 'Chat, games, collaboration'],
];

const DETAILS = [
  ['Automatic reconnect', 'n/a', 'n/a (next poll)', 'You write it', '✅ Built in, + Last-Event-ID resume', '❌ You write it (backoff + jitter)'],
  ['Binary data', '✅', '✅', '✅', '❌ UTF-8 text only', '✅'],
  ['Custom headers (Authorization)', '✅', '✅', '✅', '❌ with EventSource (cookies / fetch stream)', '❌ in the browser API (cookies / token in first message)'],
  ['Works through any proxy / firewall', '✅', '✅', '⚠️ Mind idle timeouts', '⚠️ Disable buffering', '⚠️ Some block Upgrade'],
  ['Server cost per idle client', 'None', 'A request every N s', 'One open request', 'One open connection', 'One open connection'],
  ['Horizontal scaling', 'Easy (stateless)', 'Easy', 'Needs pub/sub between servers', 'Needs pub/sub between servers', 'Sticky sessions + pub/sub'],
];

const DECISION = [
  ['Does the data only change because the user did something?', 'Request–Response'],
  ['Updates are occasional and a few seconds late is fine?', 'Polling (simplest to build and scale)'],
  ['Server must push, but only server → client?', 'SSE'],
  ['Client also sends often (chat, cursors, game input), or you need binary?', 'WebSockets'],
  ['Push is needed but SSE / WebSockets are blocked by the network?', 'Long Polling'],
];

const INTERVIEW = [
  ['Polling vs long polling?', 'Polling answers immediately, usually with nothing new, on a fixed timer. Long polling holds the request on the server until there is data or a timeout, so updates arrive almost instantly with far fewer empty responses.'],
  ['SSE vs WebSockets?', 'SSE is one-way (server → client) over plain HTTP, with automatic reconnect and resume via Last-Event-ID. WebSockets are two-way, support binary and have lower overhead per message, but you build reconnect and the message protocol yourself.'],
  ['Why does ChatGPT stream with SSE and not WebSockets?', 'The client sends one prompt (a normal POST) and the server streams many tokens back: a one-way stream. SSE-style streaming over HTTP works with existing auth, load balancers and HTTP/2, with no socket state to manage.'],
  ['How do you scale WebSockets to many servers?', 'Each server only knows its own sockets, so broadcasts go through a pub/sub layer (Redis, Kafka, NATS). Load balancers need to support Upgrade and often sticky sessions. Plan for reconnect storms with backoff + jitter.'],
  ['What happens to SSE / WebSocket when the network drops?', 'EventSource reconnects by itself after the server’s retry delay and sends Last-Event-ID so the server can replay missed events. WebSocket fires onclose and stays closed; the app must reconnect and resync state.'],
  ['Are WebSockets protected by CORS?', 'No. A page on any site can open a WebSocket to your server and the browser sends your cookies. The server must check the Origin header during the handshake (Cross-Site WebSocket Hijacking).'],
];

function Overview() {
  return (
    <div className="stack">
      <section className="card">
        <h2>How does the client find out that something changed on the server?</h2>
        <p>
          HTTP was designed for the client to ask and the server to answer. When data changes on the server (a new chat message,
          a price, a notification), the client needs a way to find out. There are five common patterns. Each demo below runs
          against the <b>same live server</b>: a fake stock price that changes every few seconds, or whenever you click{' '}
          <b>🚀 Change the price now</b>. Each demo draws a <b>timeline</b> of every request and message, so you can see the
          difference instead of just reading about it.
        </p>
        <p className="muted small" style={{ margin: 0 }}>
          Tip: keep DevTools → <b>Network</b> open on every tab, and open a second browser tab to see two clients at once.
        </p>
      </section>

      <div className="grid">
        {PATTERNS.map((p) => (
          <Link key={p.path} to={`${BASE}/${p.path}`} className="card card-link">
            <h2>{p.title}</h2>
            <p className="muted">{p.blurb}</p>
          </Link>
        ))}
      </div>

      <section className="card">
        <h2>Comparison summary</h2>
        <table>
          <thead><tr><th>Method</th><th>Direction</th><th>Freshness</th><th>On the wire</th><th>Plain HTTP</th><th>Complexity</th><th>Use case</th></tr></thead>
          <tbody>
            {COMPARISON.map((row) => <tr key={row[0]}>{row.map((cell, i) => (i === 0 ? <td key={i}><b>{cell}</b></td> : <td key={i}>{cell}</td>))}</tr>)}
          </tbody>
        </table>
      </section>

      <section className="card">
        <h2>The details that come up in interviews</h2>
        <table>
          <thead><tr><th /><th>Request–Response</th><th>Polling</th><th>Long Polling</th><th>SSE</th><th>WebSockets</th></tr></thead>
          <tbody>
            {DETAILS.map((row) => <tr key={row[0]}>{row.map((cell, i) => (i === 0 ? <td key={i}><b>{cell}</b></td> : <td key={i}>{cell}</td>))}</tr>)}
          </tbody>
        </table>
      </section>

      <section className="card">
        <h2>Which one should I use?</h2>
        <table>
          <tbody>
            {DECISION.map(([q, a]) => <tr key={q}><td>{q}</td><td><b>{a}</b></td></tr>)}
          </tbody>
        </table>
        <p className="muted small" style={{ marginTop: '0.5rem' }}>
          Real apps mix them: request–response for loading a page, SSE or WebSockets for live updates on top, and polling as a
          fallback when the connection keeps failing.
        </p>
      </section>

      <section className="card">
        <h2>Interview one-liners</h2>
        <table>
          <tbody>
            {INTERVIEW.map(([q, a]) => <tr key={q}><td style={{ width: '30%' }}><b>{q}</b></td><td>{a}</td></tr>)}
          </tbody>
        </table>
      </section>
    </div>
  );
}

export function CommunicationPatternsLab() {
  return (
    <div className="stack">
      <nav className="tabs sub-tabs">
        <NavLink to={BASE} end>Overview</NavLink>
        {PATTERNS.map((p) => <NavLink key={p.path} to={`${BASE}/${p.path}`}>{p.title}</NavLink>)}
      </nav>
      <Routes>
        <Route index element={<Overview />} />
        {PATTERNS.map(({ path, Component }) => <Route key={path} path={path} element={<Component />} />)}
        <Route path="*" element={<Navigate to={BASE} replace />} />
      </Routes>
    </div>
  );
}
