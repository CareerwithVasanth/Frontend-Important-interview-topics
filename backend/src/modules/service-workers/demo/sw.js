/*
 * Offline Daily: the service worker.
 *
 * The backend replaces {{VERSION}} with the version currently "deployed" on the server (🚀 Deploy button).
 * The browser compares sw.js byte by byte, so changing that one string is enough to ship a new worker.
 *
 * Scope: this file lives at /service-workers/demo/sw.js, so by default it controls pages under
 * /service-workers/demo/ and nothing else on the origin.
 */
const VERSION = '{{VERSION}}';

const SHELL_CACHE = `offline-daily-shell-${VERSION}`; // versioned: a deploy creates a new one, activate deletes the old
const PAGES_CACHE = 'offline-daily-pages'; // articles you have read (network first)
const API_CACHE = 'offline-daily-api'; // headlines JSON (stale-while-revalidate)
const KEEP = [SHELL_CACHE, PAGES_CACHE, API_CACHE];

// The "app shell": everything the app needs to start with no network. URLs are relative to this file.
const APP_SHELL = ['./', 'app.css', 'app.js', 'offline.html'];

const SCOPE_PATH = new URL('./', self.location).pathname;
const SHELL_PATHS = new Set(APP_SHELL.map((url) => new URL(url, self.location).pathname));
const OFFLINE_URL = new URL('offline.html', self.location).pathname;

/* ------------------------------------------------------------------ */
/* 1. install: download and store the app shell                         */
/* ------------------------------------------------------------------ */
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const cache = await caches.open(SHELL_CACHE);
        // All or nothing: if one file fails, the install fails and the previous worker stays in charge.
        await cache.addAll(APP_SHELL);
        log({ icon: '📥', text: `install: precached ${APP_SHELL.length} app-shell files into "${SHELL_CACHE}"` });
      } catch (err) {
        log({ icon: '❌', text: `install failed (${err.message}). This version will be thrown away.` });
        throw err;
      }
    })(),
  );
  // No self.skipWaiting() here on purpose: an update waits until the page asks for it (see "message" below).
});

/* ------------------------------------------------------------------ */
/* 2. activate: clean up what older versions left behind                */
/* ------------------------------------------------------------------ */
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      const old = names.filter((name) => name.startsWith('offline-daily-') && !KEEP.includes(name));
      await Promise.all(old.map((name) => caches.delete(name)));
      // Take control of pages that are already open, without waiting for them to reload.
      await self.clients.claim();
      log({
        icon: '✅',
        text: `activate: deleted ${old.length ? old.map((n) => `"${n}"`).join(', ') : 'no old caches'}, then clients.claim()`,
      });
    })(),
  );
});

/* ------------------------------------------------------------------ */
/* 3. message: talk to the pages                                         */
/* ------------------------------------------------------------------ */
self.addEventListener('message', (event) => {
  const { type } = event.data ?? {};
  if (type === 'SKIP_WAITING') {
    log({ icon: '⏭️', text: 'skipWaiting(): the page asked to activate this version now' });
    self.skipWaiting();
  } else if (type === 'GET_VERSION') {
    event.ports[0]?.postMessage({ version: VERSION });
  } else if (type === 'GET_LOG') {
    event.source?.postMessage({ type: 'SW_LOG_HISTORY', entries: history });
  }
});

/* ------------------------------------------------------------------ */
/* 4. fetch: every request from a controlled page comes through here     */
/* ------------------------------------------------------------------ */
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Not ours: other origins, non-GET requests, anything outside the demo. Not calling
  // respondWith() means "let the browser do what it would have done without a service worker".
  if (request.method !== 'GET' || url.origin !== self.location.origin || !url.pathname.startsWith(SCOPE_PATH)) return;
  if (url.pathname.startsWith(`${SCOPE_PATH}__lab/`)) return; // lab controls must always reach the server

  if (SHELL_PATHS.has(url.pathname)) {
    event.respondWith(cacheFirst(request));
  } else if (url.pathname.startsWith(`${SCOPE_PATH}api/`)) {
    event.respondWith(staleWhileRevalidate(event));
  } else if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request));
  }
});

// App shell: answer from the precache. The network is only a safety net.
async function cacheFirst(request) {
  const start = Date.now();
  const cached = await caches.match(request, { cacheName: SHELL_CACHE, ignoreSearch: true });
  if (cached) {
    logFetch(request, 'cache first', 'cache', start, `from "${SHELL_CACHE}"`);
    return cached;
  }
  const response = await fetch(request);
  logFetch(request, 'cache first', 'network', start, 'not in the precache');
  return response;
}

// Articles: try the network, keep a copy, fall back to the copy (or the offline page) when it fails.
async function networkFirst(request) {
  const start = Date.now();
  const cache = await caches.open(PAGES_CACHE);
  try {
    const response = await fetch(request);
    if (response.status >= 500) throw new Error(`server answered ${response.status}`); // treat an outage like offline
    if (response.ok) await cache.put(request, response.clone()); // a body can be read once: clone it for the cache
    logFetch(request, 'network first', 'network', start, `saved a copy in "${PAGES_CACHE}"`);
    return response;
  } catch (err) {
    const cached = await cache.match(request);
    if (cached) {
      logFetch(request, 'network first', 'cache', start, `network failed (${err.message}), served the copy saved earlier`);
      return cached;
    }
    logFetch(request, 'network first', 'offline', start, `network failed (${err.message}) and never visited: offline page`);
    return (await caches.match(OFFLINE_URL, { cacheName: SHELL_CACHE })) ?? Response.error();
  }
}

// Headlines: answer instantly with the saved copy, refresh the copy in the background for next time.
async function staleWhileRevalidate(event) {
  const { request } = event;
  const start = Date.now();
  const cache = await caches.open(API_CACHE);
  const cached = await cache.match(request);

  const refresh = fetch(request).then(async (response) => {
    if (response.ok) await cache.put(request, response.clone());
    return response;
  });

  if (cached) {
    // waitUntil keeps the worker alive until the background refresh is done.
    event.waitUntil(
      refresh.then(
        (r) => log({ icon: '🔄', text: r.ok ? 'background refresh: saved a newer headlines copy for next time' : `background refresh failed: HTTP ${r.status}` }),
        () => log({ icon: '🔄', text: 'background refresh failed: offline. Keeping the old copy.' }),
      ),
    );
    logFetch(request, 'stale-while-revalidate', 'cache', start, 'served the saved copy instantly, refreshing in the background');
    return withSource(cached, 'cache');
  }

  try {
    const response = await refresh;
    logFetch(request, 'stale-while-revalidate', 'network', start, response.ok ? 'nothing saved yet: waited for the network' : `HTTP ${response.status}`);
    return withSource(response, 'network');
  } catch {
    logFetch(request, 'stale-while-revalidate', 'offline', start, 'offline and nothing saved yet');
    return new Response(JSON.stringify({ error: 'Offline, and no saved copy yet' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json', 'X-SW-Source': 'offline' },
    });
  }
}

// Cached responses are read-only, so build a new Response to add a header the page can read.
function withSource(response, source) {
  const headers = new Headers(response.headers);
  headers.set('X-SW-Source', source);
  headers.set('X-SW-Version', VERSION);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

/* ------------------------------------------------------------------ */
/* Lab plumbing: report what the worker does to every open demo page     */
/* ------------------------------------------------------------------ */
// Workers are stopped when idle, so this in-memory history can disappear at any time. Never keep
// important state in global variables: use Cache Storage or IndexedDB.
const history = [];
let seq = 0;

async function log(entry) {
  const full = { id: `${VERSION}-${++seq}`, version: VERSION, time: Date.now(), ...entry };
  history.push(full);
  if (history.length > 50) history.shift();
  const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const client of windows) client.postMessage({ type: 'SW_LOG', entry: full });
}

const ICONS = { cache: '⚡', network: '🌐', offline: '📴' };

function logFetch(request, strategy, source, start, note) {
  const url = new URL(request.url);
  const path = url.pathname.replace(SCOPE_PATH, './') + url.search;
  return log({ icon: ICONS[source], text: `${request.mode === 'navigate' ? 'page' : 'fetch'} ${path} · ${strategy} → ${source} (${Date.now() - start}ms): ${note}` });
}
