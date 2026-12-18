// The shared "server data" every communication pattern watches: a fake stock price.
// Each change bumps `version`, so clients can tell new data from data they already have,
// and carries `publishedAt`, so the frontend can measure how late each pattern found out.

const HISTORY_SIZE = 200;
const AUTO_MIN_MS = 3_000;
const AUTO_MAX_MS = 8_000;

let ticker = {
  version: 1,
  symbol: 'ACME',
  price: 100,
  change: 0,
  changePct: 0,
  publishedAt: Date.now(),
  source: 'seed',
  note: null,
};

// Recent updates, so an SSE client that reconnects with Last-Event-ID can catch up.
const history = [ticker];
const listeners = new Set();
let autoTimer = null;
let autoEnabled = true;

export function getTicker() {
  return ticker;
}

export function historySince(version) {
  return history.filter((t) => t.version > version);
}

export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function publish({ source = 'manual', note = null } = {}) {
  const pct = (Math.random() * 4 - 2) / 100; // -2% .. +2%
  const price = Math.max(1, Math.round(ticker.price * (1 + pct) * 100) / 100);
  const change = Math.round((price - ticker.price) * 100) / 100;
  ticker = {
    version: ticker.version + 1,
    symbol: ticker.symbol,
    price,
    change,
    changePct: Math.round((change / ticker.price) * 10_000) / 100,
    publishedAt: Date.now(),
    source,
    note: note ? String(note).slice(0, 120) : null,
  };
  history.push(ticker);
  if (history.length > HISTORY_SIZE) history.shift();
  for (const listener of listeners) listener(ticker);
  return ticker;
}

function scheduleAuto() {
  clearTimeout(autoTimer);
  if (!autoEnabled) return;
  const wait = AUTO_MIN_MS + Math.random() * (AUTO_MAX_MS - AUTO_MIN_MS);
  autoTimer = setTimeout(() => {
    publish({ source: 'auto' });
    scheduleAuto();
  }, wait);
}

export function setAuto(enabled) {
  autoEnabled = Boolean(enabled);
  scheduleAuto();
  return autoEnabled;
}

export function isAuto() {
  return autoEnabled;
}

export function startTicker() {
  scheduleAuto();
}
