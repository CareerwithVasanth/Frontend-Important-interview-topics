// Every demo talks to the backend through the Vite proxy, so HTTP, SSE and WebSockets are all same-origin.
export const API = '/api/communication-patterns';

export const WS_URL = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${API}/ws`;

export async function postJson(path, body) {
  const res = await fetch(`${API}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function getJson(path) {
  const res = await fetch(`${API}${path}`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export const sleep = (ms, signal) =>
  new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => { clearTimeout(timer); resolve(); }, { once: true });
  });

export const formatPrice = (n) => `$${n.toFixed(2)}`;
export const seconds = (ms) => `${(ms / 1000).toFixed(1)}s`;

export const avgDelay = (stats) => (stats.fresh ? stats.totalDelay / stats.fresh : null);
