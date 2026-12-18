import { WebSocketServer } from 'ws';
import { config } from '../../config.js';
import { getTicker, subscribe } from './ticker.js';

export const WS_PATH = '/api/communication-patterns/ws';
const HEARTBEAT_MS = 30_000;

// noServer: share port 4000 with Express and only take over upgrade requests for WS_PATH.
const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });
let nextId = 1;

export function socketCount() {
  return wss.clients.size;
}

function send(ws, message) {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(message));
}

function broadcast(message) {
  for (const ws of wss.clients) send(ws, message);
}

wss.on('connection', (ws) => {
  ws.id = nextId++;
  ws.name = `guest-${ws.id}`;
  ws.isAlive = true;
  console.log(`[ws] #${ws.id} connected (${wss.clients.size} online)`);

  send(ws, { type: 'welcome', id: ws.id, name: ws.name, online: wss.clients.size, ticker: getTicker() });
  broadcast({ type: 'presence', online: wss.clients.size, text: `${ws.name} joined` });

  ws.on('pong', () => { ws.isAlive = true; });

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return send(ws, { type: 'error', message: 'Messages must be JSON' });
    }

    if (msg.type === 'ping') {
      // Application-level ping so the page can measure the round trip.
      return send(ws, { type: 'pong', sentAt: msg.sentAt, serverTime: Date.now() });
    }
    if (msg.type === 'rename') {
      ws.name = String(msg.name ?? '').trim().slice(0, 24) || ws.name;
      return send(ws, { type: 'renamed', name: ws.name });
    }
    if (msg.type === 'chat') {
      const text = String(msg.text ?? '').trim().slice(0, 300);
      if (!text) return;
      console.log(`[ws] #${ws.id} ${ws.name}: ${text}`);
      return broadcast({ type: 'chat', fromId: ws.id, from: ws.name, text, at: Date.now() });
    }
    send(ws, { type: 'error', message: `Unknown message type "${msg.type}"` });
  });

  ws.on('close', (code) => {
    console.log(`[ws] #${ws.id} closed (code ${code}, ${wss.clients.size} online)`);
    broadcast({ type: 'presence', online: wss.clients.size, text: `${ws.name} left` });
  });
});

// The same price updates the other patterns see, pushed to every socket.
subscribe((ticker) => broadcast({ type: 'tick', ticker }));

// Protocol-level ping frames detect dead peers (laptop lid closed, Wi-Fi gone) that never send a close frame.
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) {
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    ws.ping();
  }
}, HEARTBEAT_MS).unref();

// Simulates a server restart: every socket is closed. Unlike EventSource, WebSocket never reconnects by itself.
export function dropAllSockets() {
  const count = wss.clients.size;
  for (const ws of wss.clients) ws.close(1012, 'Service restart (demo)');
  return count;
}

export function attachWebSocketServer(server) {
  server.on('upgrade', (req, socket, head) => {
    const { pathname } = new URL(req.url, 'http://localhost');
    if (pathname !== WS_PATH) return;

    // WebSockets are not covered by CORS: any site could open one to us with the user's cookies.
    // Checking Origin is the server's job (Cross-Site WebSocket Hijacking).
    const origin = req.headers.origin;
    if (origin && !config.frontendOrigins.includes(origin)) {
      console.log(`[ws] rejected upgrade from origin ${origin}`);
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
      return socket.destroy();
    }

    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  });
  console.log(`WebSocket server ready on ws://localhost:${config.port}${WS_PATH}`);
}
