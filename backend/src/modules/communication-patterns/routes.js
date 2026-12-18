import { Router } from 'express';
import { getTicker, historySince, isAuto, publish, setAuto, startTicker, subscribe } from './ticker.js';
import { attachWebSocketServer, dropAllSockets, socketCount } from './websocket.js';

export const communicationPatternsRouter = Router();

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const clamp = (value, min, max, fallback) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(Math.max(n, min), max) : fallback;
};

// Every answer must come from the server, never from the HTTP cache.
communicationPatternsRouter.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

// Connections the server is currently holding open, per pattern.
const longPollWaiters = new Set();
const sseClients = new Set();

function connections() {
  return { longPolls: longPollWaiters.size, sseStreams: sseClients.size, webSockets: socketCount() };
}

/* ------------------------------------------------------------------ */
/* Server controls (shared by every demo)                              */
/* ------------------------------------------------------------------ */
communicationPatternsRouter.get('/control', (_req, res) => {
  res.json({ auto: isAuto(), ticker: getTicker(), connections: connections() });
});

communicationPatternsRouter.post('/publish', (req, res) => {
  const ticker = publish({ source: 'manual', note: req.body?.note });
  res.json({ ticker, connections: connections() });
});

communicationPatternsRouter.post('/auto', (req, res) => {
  res.json({ auto: setAuto(req.body?.enabled) });
});

/* ------------------------------------------------------------------ */
/* 1 + 2. Request–response and polling: a plain GET                    */
/* ------------------------------------------------------------------ */
// Polling needs no server changes at all: the client simply calls this on a timer.
// ?delay=ms simulates a slow server so the request stays "pending" in DevTools.
communicationPatternsRouter.get('/ticker', async (req, res) => {
  const delay = clamp(req.query.delay, 0, 10_000, 0);
  if (delay) await sleep(delay);
  res.json(getTicker());
});

/* ------------------------------------------------------------------ */
/* 3. Long polling                                                     */
/* ------------------------------------------------------------------ */
// The client sends the version it already has. If the server has something newer it answers
// at once; otherwise it parks the request until the next publish or until the timeout.
// Sending `since` closes the gap between "response arrived" and "next request sent":
// anything published in between is returned immediately by the next request.
communicationPatternsRouter.get('/long-poll', (req, res) => {
  const since = Number(req.query.since);
  const timeoutMs = clamp(req.query.timeout, 1_000, 60_000, 25_000);
  const started = Date.now();
  const current = getTicker();

  if (!Number.isFinite(since) || since !== current.version) {
    return res.json({ ticker: current, waitedMs: 0, waiting: longPollWaiters.size });
  }

  const waiter = { done: false };
  longPollWaiters.add(waiter);

  const finish = (send) => {
    if (waiter.done) return;
    waiter.done = true;
    longPollWaiters.delete(waiter);
    unsubscribe();
    clearTimeout(timer);
    send?.();
  };

  const unsubscribe = subscribe((ticker) =>
    finish(() => res.json({ ticker, waitedMs: Date.now() - started, waiting: longPollWaiters.size })),
  );
  // Nothing changed in time: 204 No Content tells the client "ask again".
  const timer = setTimeout(() => finish(() => res.status(204).end()), timeoutMs);
  // The browser gave up (tab closed, AbortController, navigation): stop holding it.
  req.on('close', () => finish());
});

/* ------------------------------------------------------------------ */
/* 4. Server-Sent Events                                               */
/* ------------------------------------------------------------------ */
const RETRY_MS = 3_000;
const HEARTBEAT_MS = 15_000;

function writeEvent(res, { id, event, data }) {
  let frame = '';
  if (id !== undefined) frame += `id: ${id}\n`;
  if (event) frame += `event: ${event}\n`;
  frame += `data: ${JSON.stringify(data)}\n\n`;
  res.write(frame);
}

communicationPatternsRouter.get('/events', (req, res) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-store',
    Connection: 'keep-alive',
    // Stops proxies such as nginx from buffering the stream.
    'X-Accel-Buffering': 'no',
  });
  res.flushHeaders();

  // How long the browser waits before reconnecting if the connection drops.
  res.write(`retry: ${RETRY_MS}\n\n`);

  const client = { res };
  sseClients.add(client);

  // On reconnect the browser sends back the last id it saw. Replay what it missed.
  const lastEventId = Number(req.headers['last-event-id']);
  const current = getTicker();
  const missed = Number.isFinite(lastEventId) && lastEventId < current.version ? historySince(lastEventId) : [];

  if (Number.isFinite(lastEventId) && missed.length) {
    for (const ticker of missed) writeEvent(res, { id: ticker.version, data: { ...ticker, kind: 'replay' } });
  } else if (!Number.isFinite(lastEventId) || lastEventId !== current.version) {
    writeEvent(res, { id: current.version, data: { ...current, kind: 'snapshot' } });
  }
  writeEvent(res, {
    event: 'notification',
    data: {
      text: Number.isFinite(lastEventId)
        ? `Welcome back! You last saw v${lastEventId}, replayed ${missed.length} missed update(s).`
        : 'Connected. You will now receive every price change.',
      clients: sseClients.size,
    },
  });

  const unsubscribe = subscribe((ticker) => {
    writeEvent(res, { id: ticker.version, data: { ...ticker, kind: 'live' } });
    // A second, *named* event type: only `addEventListener('notification')` receives it.
    if (Math.abs(ticker.changePct) >= 1.5 || ticker.note) {
      writeEvent(res, {
        event: 'notification',
        data: { text: ticker.note ?? `Big move: ${ticker.symbol} ${ticker.changePct > 0 ? '+' : ''}${ticker.changePct}%`, clients: sseClients.size },
      });
    }
  });

  // Comment lines (starting with ":") are ignored by EventSource but keep idle proxies from closing the stream.
  const heartbeat = setInterval(() => res.write(`: heartbeat ${Date.now()}\n\n`), HEARTBEAT_MS);

  client.close = () => {
    clearInterval(heartbeat);
    unsubscribe();
    sseClients.delete(client);
  };
  req.on('close', client.close);
});

// Simulates a network blip: the server ends every stream. EventSource reconnects on its own,
// sends Last-Event-ID, and the replay above delivers whatever was published in the gap.
communicationPatternsRouter.post('/events/drop', (req, res) => {
  const publishWhileDown = clamp(req.body?.publishWhileDown, 0, 5, 0);
  const dropped = sseClients.size;
  for (const client of [...sseClients]) {
    client.close();
    client.res.end();
  }
  for (let i = 0; i < publishWhileDown; i++) publish({ source: 'while-disconnected' });
  res.json({ dropped, published: publishWhileDown, version: getTicker().version });
});

communicationPatternsRouter.post('/events/notify', (req, res) => {
  const text = String(req.body?.text ?? 'Hello from the server 👋').slice(0, 120);
  for (const { res: stream } of sseClients) writeEvent(stream, { event: 'notification', data: { text, clients: sseClients.size } });
  res.json({ delivered: sseClients.size });
});

/* ------------------------------------------------------------------ */
/* 5. WebSockets (the socket itself lives in websocket.js)             */
/* ------------------------------------------------------------------ */
communicationPatternsRouter.post('/ws/drop', (_req, res) => {
  res.json({ dropped: dropAllSockets() });
});

// Runs once the HTTP server is listening: starts the auto-publishing ticker and
// lets the WebSocket server take over upgrade requests on the same port.
export function startCommunicationPatterns(server) {
  startTicker();
  attachWebSocketServer(server);
}
