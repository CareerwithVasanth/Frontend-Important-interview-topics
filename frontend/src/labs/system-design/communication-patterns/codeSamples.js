// Code shown under each demo. Simplified from backend/src/modules/communication-patterns/ and transports.js.

export const REQUEST_RESPONSE = {
  backend: `import express from 'express';
const app = express();

app.get('/api/ticker', (req, res) => {
  res.set('Cache-Control', 'no-store'); // always ask the server, never the HTTP cache
  res.json(getTicker()); // { version, price, change, publishedAt }
});

app.listen(4000);`,
  frontend: `async function loadPrice() {
  const res = await fetch('/api/ticker');
  if (!res.ok) throw new Error(\`HTTP \${res.status}\`);
  const ticker = await res.json();
  render(ticker);
  // That's it. The connection is done. If the price changes a second later,
  // this page will not know until the user (or code) calls loadPrice() again.
}

document.querySelector('#refresh').addEventListener('click', loadPrice);`,
};

export const POLLING = {
  backend: `// Nothing new: polling reuses the exact same endpoint as request–response.
app.get('/api/ticker', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(getTicker());
});`,
  frontend: `let lastVersion = null;

async function poll() {
  // Optional: don't waste requests while nobody is looking.
  if (document.visibilityState !== 'hidden') {
    try {
      const ticker = await (await fetch('/api/ticker')).json();
      if (ticker.version !== lastVersion) {   // only re-render on a real change
        lastVersion = ticker.version;
        render(ticker);
      }
    } catch (err) {
      console.error('poll failed', err);
    }
  }
  // setTimeout AFTER the response, not setInterval: a slow server never
  // gets a second request before the first one has finished.
  timer = setTimeout(poll, 3000);
}

let timer;
poll();
// stop: clearTimeout(timer)`,
  react: `function usePolling(url, intervalMs) {
  const [data, setData] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    let timer;
    async function poll() {
      try {
        const res = await fetch(url, { signal: controller.signal });
        setData(await res.json());
      } catch (err) {
        if (controller.signal.aborted) return; // unmounted
      }
      timer = setTimeout(poll, intervalMs);
    }
    poll();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [url, intervalMs]);

  return data;
}`,
};

export const LONG_POLLING = {
  backend: `app.get('/api/long-poll', (req, res) => {
  const since = Number(req.query.since);
  const current = getTicker();

  // Client is behind (or new): answer immediately.
  if (since !== current.version) return res.json({ ticker: current });

  // Client is up to date: park the request until something changes.
  const unsubscribe = subscribe((ticker) => {      // called on every publish
    cleanup();
    res.json({ ticker });
  });
  const timer = setTimeout(() => {                  // nothing happened in time
    cleanup();
    res.status(204).end();                          // "no news, ask again"
  }, 25_000);
  function cleanup() { unsubscribe(); clearTimeout(timer); }

  req.on('close', cleanup);                         // client gave up / navigated away
});`,
  frontend: `async function longPoll(signal) {
  let version = null;
  let failures = 0;

  while (!signal.aborted) {
    try {
      const qs = version === null ? '' : \`?since=\${version}\`;
      const res = await fetch('/api/long-poll' + qs, { signal });

      if (res.status === 204) continue;           // timed out: ask again right away

      const { ticker } = await res.json();
      version = ticker.version;                   // sending it back closes the gap
      render(ticker);                             // between two requests
      failures = 0;
    } catch (err) {
      if (signal.aborted) return;
      // Server down? Back off, or every client turns into a tight retry loop.
      await sleep(Math.min(1000 * 2 ** failures++, 15_000));
    }
  }
}

const controller = new AbortController();
longPoll(controller.signal);
// stop: controller.abort()`,
};

export const SSE = {
  backend: `app.get('/api/events', (req, res) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',   // this header makes it SSE
    'Cache-Control': 'no-store',
    Connection: 'keep-alive',
  });
  res.write('retry: 3000\\n\\n');          // reconnect delay for the browser

  // Reconnecting browsers tell us the last id they saw: replay what they missed.
  const lastId = Number(req.headers['last-event-id']);
  if (lastId) for (const t of historySince(lastId)) send(t);
  else send(getTicker());

  function send(ticker) {
    res.write(\`id: \${ticker.version}\\ndata: \${JSON.stringify(ticker)}\\n\\n\`);
  }
  const unsubscribe = subscribe((ticker) => {
    send(ticker);
    if (Math.abs(ticker.changePct) > 1.5) {
      // A named event: only addEventListener('notification') receives it
      res.write(\`event: notification\\ndata: {"text":"Big move!"}\\n\\n\`);
    }
  });
  // Comment lines keep proxies from closing an idle stream
  const heartbeat = setInterval(() => res.write(': ping\\n\\n'), 15_000);

  req.on('close', () => { unsubscribe(); clearInterval(heartbeat); });
});`,
  frontend: `const es = new EventSource('/api/events');
// cross-origin + cookies: new EventSource(url, { withCredentials: true })

es.onopen = () => console.log('open');           // also fires after each reconnect

es.onmessage = (event) => {                      // events WITHOUT an "event:" field
  const ticker = JSON.parse(event.data);
  console.log('id', event.lastEventId);          // from the "id:" field
  render(ticker);
};

es.addEventListener('notification', (event) => { // events WITH "event: notification"
  showToast(JSON.parse(event.data).text);
});

es.onerror = () => {
  if (es.readyState === EventSource.CONNECTING) {
    // Lost the connection. The browser retries on its own and sends Last-Event-ID.
  } else if (es.readyState === EventSource.CLOSED) {
    // Gave up for good (non-200 status or wrong Content-Type).
  }
};

// When you no longer need it:
es.close();`,
  react: `function LivePrice() {
  const [ticker, setTicker] = useState(null);
  const [status, setStatus] = useState('connecting');

  useEffect(() => {
    const es = new EventSource('/api/events');
    es.onopen = () => setStatus('open');
    es.onmessage = (e) => setTicker(JSON.parse(e.data));
    es.onerror = () => setStatus(es.readyState === EventSource.CLOSED ? 'closed' : 'reconnecting');
    return () => es.close();           // unmount = close the stream
  }, []);

  return <p>{status}: {ticker ? ticker.price : '–'}</p>;
}`,
};

export const WEBSOCKETS = {
  backend: `import { WebSocketServer } from 'ws';   // npm install ws

const wss = new WebSocketServer({ noServer: true });
const server = app.listen(4000);

server.on('upgrade', (req, socket, head) => {
  if (req.url !== '/api/ws') return socket.destroy();
  // WebSockets ignore CORS: check Origin yourself (Cross-Site WebSocket Hijacking)
  if (!ALLOWED_ORIGINS.includes(req.headers.origin)) return socket.destroy();
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
});

wss.on('connection', (ws) => {
  ws.send(JSON.stringify({ type: 'welcome', ticker: getTicker() }));

  ws.on('message', (raw) => {                 // client → server, any time
    const msg = JSON.parse(raw);
    if (msg.type === 'chat') broadcast({ type: 'chat', text: msg.text });
    if (msg.type === 'ping') ws.send(JSON.stringify({ type: 'pong', sentAt: msg.sentAt }));
  });
});

function broadcast(message) {
  for (const client of wss.clients) client.send(JSON.stringify(message));
}
subscribe((ticker) => broadcast({ type: 'tick', ticker }));   // server → client, any time`,
  frontend: `let socket;
let attempt = 0;

function connect() {
  socket = new WebSocket(\`ws://\${location.host}/api/ws\`);   // wss:// on https

  socket.onopen = () => {
    attempt = 0;
    socket.send(JSON.stringify({ type: 'chat', text: 'Hello server!' }));
  };

  socket.onmessage = (event) => {
    const msg = JSON.parse(event.data);     // you design the message format
    if (msg.type === 'tick') render(msg.ticker);
    if (msg.type === 'chat') addChatLine(msg);
  };

  socket.onclose = (event) => {
    // No built-in reconnect (unlike EventSource). Backoff + jitter:
    if (event.code === 1000) return;        // we closed it on purpose
    const delay = Math.min(1000 * 2 ** attempt++, 10_000) * (0.5 + Math.random() / 2);
    setTimeout(connect, delay);
  };
}

connect();
// send any time: socket.send(JSON.stringify({ type: 'chat', text }))
// leave:         socket.close(1000, 'bye')`,
};
