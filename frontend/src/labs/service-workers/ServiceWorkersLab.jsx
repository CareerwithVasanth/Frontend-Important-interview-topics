import { Link } from 'react-router';

// The demo app is plain HTML served by the Node backend on :4000, NOT a React route. A service worker controls
// every page in its scope, so keeping it on another origin means it can never intercept this React app's requests.
const DEMO_URL = 'http://localhost:4000/service-workers/demo/';
const SOURCE_DIR = 'backend/src/modules/service-workers/demo';
// The global <pre> style wraps with break-all, which splits code mid-word. Scroll instead.
const CODE_STYLE = { whiteSpace: 'pre', wordBreak: 'normal', overflowX: 'auto' };

const FLOW = `┌──────────────┐  fetch('api/headlines')  ┌───────────────────────┐  cache.match()  ┌───────────────┐
│     Page     │ ───────────────────────▶ │    Service worker     │ ──────────────▶ │ Cache Storage │
│ (controlled) │ ◀─────────────────────── │    'fetch' event:     │ ◀────────────── └───────────────┘
└──────────────┘        a Response        │ event.respondWith()   │     fetch()     ┌───────────────┐
                                          │ decides where from    │ ──────────────▶ │    Network    │
                                          └───────────────────────┘ ◀────────────── └───────────────┘`;

const LIFECYCLE = [
  ['register()', 'The page tells the browser where sw.js is. The browser downloads it in the background.', 'Click "Register sw.js".'],
  ['install', 'Runs once per version. Precache the app shell. If any file fails, the whole version is thrown away.', '📥 precached 4 app-shell files'],
  ['waiting', 'Installed, but an older version still controls open tabs. It waits until they are all closed, or until skipWaiting().', 'After a deploy: the yellow banner'],
  ['activate', 'The new version takes over. Delete caches from older versions. clients.claim() takes control of open pages.', '✅ deleted "offline-daily-shell-v1"'],
  ['fetch / message / push …', 'Idle until an event arrives. The browser stops it when idle and restarts it on the next event.', '⚡ / 🌐 / 📴 lines in the log'],
  ['redundant', 'Replaced by a newer version, failed to install, or unregistered.', '"Unregister & clear caches"'],
];

const STRATEGIES = [
  ['App shell: ./, app.css, app.js, offline.html', 'Cache first (precached at install)', 'The app opens instantly and offline. Changes only when a new worker ships a new shell.'],
  ['Articles: article.html?id=…', 'Network first, cache as fallback, then offline.html', 'Always fresh when online. Articles you read before still open offline.'],
  ['Headlines API: api/headlines', 'Stale-while-revalidate', 'Shows the saved copy instantly (0ms instead of ~1s), updates it in the background for next time.'],
  ['__lab/*, other origins, POST', 'Not handled (no respondWith)', 'The browser does exactly what it would do without a service worker.'],
];

const WALKTHROUGH = [
  <>Open the demo and DevTools → <b>Application → Service workers</b>. The status says <b>not controlled</b> and headlines take ~1s: no service worker yet.</>,
  <>Click <b>Register sw.js</b>. The log shows <code>install</code> (the app shell is precached) and <code>activate</code>, then <code>controllerchange</code>: <code>clients.claim()</code> took over the page without a reload.</>,
  <>Click <b>Refresh headlines</b> twice. The first is <b>🌐 network via the service worker</b> (~1s, and saved). The second is <b>⚡ service worker cache</b> in a few ms, with an older &quot;generated at&quot; time: stale-while-revalidate refreshed the copy in the background for next time.</>,
  <>Open one article, come back, then click <b>🔌 Take the server down</b> (or tick <b>Offline</b> in DevTools). Reload: the page still opens (app shell). The article you read opens from the cache. Any other article shows <code>offline.html</code>. Bring the server back.</>,
  <>Click <b>🚀 Deploy a new version</b>, then reload. You still see the <b>old colour and version</b>, and a banner says the new version is <b>waiting</b>. A reload is not enough because the old worker keeps the tab until every tab is closed.</>,
  <>Click <b>Update &amp; reload</b>. The page sends <code>SKIP_WAITING</code>, the new worker activates and deletes <code>offline-daily-shell-v1</code>, and the page reloads with the new colour.</>,
  <>Watch the backend terminal throughout: requests answered from the cache <b>never reach the server</b>.</>,
];

const CODE_REGISTER = `// page (app.js): real apps register on every load. The browser skips the download if sw.js is unchanged.
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js', { scope: './' }); // scope = the URLs it may control
  });
}`;

const CODE_INSTALL = `// sw.js
const VERSION = 'v1';
const SHELL_CACHE = \`offline-daily-shell-\${VERSION}\`;
const APP_SHELL = ['./', 'app.css', 'app.js', 'offline.html'];

self.addEventListener('install', (event) => {
  // waitUntil: "don't finish installing until this promise settles". If it rejects, the install fails.
  event.waitUntil(caches.open(SHELL_CACHE).then((cache) => cache.addAll(APP_SHELL)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names
      .filter((n) => n.startsWith('offline-daily-shell-') && n !== SHELL_CACHE)
      .map((n) => caches.delete(n)));          // old versions never expire on their own
    await self.clients.claim();                // control already-open pages now
  })());
});`;

const CODE_FETCH = `self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin) return; // not ours: browser default

  if (SHELL_PATHS.has(url.pathname))       event.respondWith(cacheFirst(request));
  else if (url.pathname.includes('/api/')) event.respondWith(staleWhileRevalidate(event));
  else if (request.mode === 'navigate')    event.respondWith(networkFirst(request));
});

async function networkFirst(request) {
  const cache = await caches.open('offline-daily-pages');
  try {
    const response = await fetch(request);
    if (response.ok) await cache.put(request, response.clone()); // a body can only be read once
    return response;
  } catch {
    return (await cache.match(request)) ?? caches.match('offline.html');
  }
}

async function staleWhileRevalidate(event) {
  const cache = await caches.open('offline-daily-api');
  const cached = await cache.match(event.request);
  const refresh = fetch(event.request).then(async (response) => {
    if (response.ok) await cache.put(event.request, response.clone());
    return response;
  });
  if (cached) {
    event.waitUntil(refresh.catch(() => {})); // keep the worker alive until the refresh is saved
    return cached;
  }
  return refresh;
}`;

const CODE_UPDATE = `// page: show "new version available" and let the user decide
const reg = await navigator.serviceWorker.getRegistration();
reg.addEventListener('updatefound', () => {
  reg.installing.addEventListener('statechange', (e) => {
    if (e.target.state === 'installed' && navigator.serviceWorker.controller) showUpdateBanner();
  });
});
updateButton.onclick = () => reg.waiting.postMessage({ type: 'SKIP_WAITING' });
navigator.serviceWorker.addEventListener('controllerchange', () => location.reload());

// sw.js
self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});`;

const GOTCHAS = [
  ['Why is the very first visit not controlled?', 'The page loaded before the worker existed. Requests are only intercepted for pages that were controlled when they started. Either reload, or call clients.claim() in activate, as this demo does.'],
  ['I deployed, but users still see the old version.', 'The new worker is waiting for every tab running the old one to close. Show an update prompt and call skipWaiting(), or wait for the tabs to close. Reloading a single tab is not enough.'],
  ['Why not always call skipWaiting() in install?', 'The page was loaded with the old HTML/JS but would now be served the new CSS/JS and API responses by the new worker. Mixing versions can break the page. Do it when the page agrees, then reload.'],
  ['How does the browser know there is an update?', 'It re-downloads sw.js on navigations in scope, on registration.update(), and after 24 hours at most, bypassing the HTTP cache. Any byte change counts, which is why tools inject a version or file hashes.'],
  ['What is the scope?', 'By default, the folder sw.js is served from. /service-workers/demo/sw.js can only control /service-workers/demo/*. Serving it from the site root lets it control the whole origin.'],
  ['Can it touch the DOM, localStorage or window?', 'No. It is a worker: no DOM, no synchronous APIs. It talks to pages with postMessage and stores data in Cache Storage or IndexedDB.'],
  ['Can I keep state in a global variable?', 'Not reliably. The browser stops idle workers after ~30s and starts them again on the next event, which resets globals. Persist anything important.'],
  ['Where does it work?', 'Only in secure contexts: HTTPS, or localhost during development. It cannot be registered from file:// or an http:// LAN IP.'],
  ['How do I debug it?', 'DevTools → Application → Service workers: Update on reload, Bypass for network, Offline, skipWaiting, Unregister. Cache storage is in the same panel. chrome://serviceworker-internals lists every worker.'],
  ['Do I have to write this by hand?', 'No. Workbox (or vite-plugin-pwa) generates the precache list with file hashes and gives you the strategies as one-liners. Knowing what it generates is what this lab is for.'],
];

const OTHER_USES = [
  ['Push notifications', 'push event + showNotification(), even when no tab is open'],
  ['Background Sync', 'sync event: retry a failed POST (a sent message, a form) when the connection is back'],
  ['Navigation preload', 'Start the network request for a page while the worker is still booting'],
  ['Installable PWA', 'A service worker + web app manifest lets users install the site like an app'],
];

export function ServiceWorkersLab() {
  return (
    <main className="container stack">
      <div>
        <h1>⚙️ Service Workers: a programmable proxy in the browser</h1>
        <p className="muted">
          The technology behind offline apps, instant repeat visits, push notifications and installable PWAs. This
          chapter explains how they work, then walks through <b>Offline Daily</b>, a small news app with a real service
          worker that you can break, update and take offline.
        </p>
      </div>

      <section className="card">
        <h2>What is a service worker, in plain words?</h2>
        <p>
          A JavaScript file that the browser runs <b>separately from your page</b> and places <b>between your page and
          the network</b>. Think of a receptionist: every request a page makes (HTML, CSS, images, <code>fetch()</code>
          calls) goes to the receptionist first, who can answer from the filing cabinet (<b>Cache Storage</b>), forward
          it to the network, or write a reply from scratch.
        </p>
        <ul>
          <li><b>It is a worker:</b> its own thread, no DOM access, event-driven (<code>install</code>, <code>activate</code>, <code>fetch</code>, <code>message</code>, <code>push</code>, <code>sync</code>).</li>
          <li><b>It outlives the page:</b> once registered, it stays installed and handles requests for every future visit, even with no network.</li>
          <li><b>It has a scope:</b> it only controls pages under the folder it was served from.</li>
          <li><b>It is short-lived:</b> the browser starts it when an event arrives and stops it when idle.</li>
        </ul>
        <pre style={CODE_STYLE}>{FLOW}</pre>
        <p className="muted small">
          Cache Storage (see <Link to="/storage/cache-storage">Storage → Cache Storage</Link>) is where it keeps responses.
          The difference is that a service worker can answer <i>any</i> request, including <code>&lt;img&gt;</code>, CSS and
          the page&apos;s own HTML, which plain page JavaScript can&apos;t.
        </p>
      </section>

      <section className="card">
        <h2>The lifecycle</h2>
        <table>
          <thead><tr><th>Stage</th><th>What happens / what you do there</th><th>In the demo</th></tr></thead>
          <tbody>
            {LIFECYCLE.map(([stage, what, demo]) => (
              <tr key={stage}><td><b><code>{stage}</code></b></td><td>{what}</td><td className="muted">{demo}</td></tr>
            ))}
          </tbody>
        </table>
        <p className="muted small" style={{ marginTop: '0.5rem' }}>
          The rule behind all of it: <b>only one version controls a page at a time</b>, so a page never runs half old
          code and half new code. That is why updates wait.
        </p>
      </section>

      <section className="card stack" style={{ gap: '0.5rem' }}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2>The example: 📰 Offline Daily</h2>
          <a className="button good" href={DEMO_URL} target="_blank" rel="noreferrer">Open the demo ↗</a>
        </div>
        <p>
          A news app with three kinds of content, each cached differently. The page shows the worker&apos;s status,
          the caches it creates, and a live log of every request it handles. Lab controls let you <b>deploy a new
          version</b> (a new <code>sw.js</code> and a new accent colour) and <b>take the server down</b>.
        </p>
        <table>
          <thead><tr><th>Request</th><th>Strategy</th><th>Why</th></tr></thead>
          <tbody>
            {STRATEGIES.map(([req, strategy, why]) => (
              <tr key={req}><td className="mono">{req}</td><td><b>{strategy}</b></td><td>{why}</td></tr>
            ))}
          </tbody>
        </table>
        <div className="lesson" style={{ marginTop: '0.5rem' }}>
          <b>Try this, in order:</b>
          <ol className="steps">{WALKTHROUGH.map((step, i) => <li key={i}>{step}</li>)}</ol>
        </div>
        <p className="muted small">
          The demo runs on <code>localhost:4000</code>, a different origin from this React app, so its worker can&apos;t
          affect the other labs. Use a regular Chrome/Edge/Firefox window: some editor preview browsers block service
          workers. Source: <code>{SOURCE_DIR}/sw.js</code> (the worker) and <code>app.js</code> (the page).
        </p>
      </section>

      <section className="card">
        <h2>1 · Register it (page)</h2>
        <pre style={CODE_STYLE}>{CODE_REGISTER}</pre>
      </section>

      <section className="card">
        <h2>2 · Install and activate (sw.js)</h2>
        <pre style={CODE_STYLE}>{CODE_INSTALL}</pre>
      </section>

      <section className="card">
        <h2>3 · Intercept requests (sw.js)</h2>
        <pre style={CODE_STYLE}>{CODE_FETCH}</pre>
      </section>

      <section className="card">
        <h2>4 · Ship an update without breaking open tabs</h2>
        <pre style={CODE_STYLE}>{CODE_UPDATE}</pre>
        <p className="muted small">
          <code>controllerchange</code> also fires the first time <code>clients.claim()</code> takes over. The demo only
          reloads when the user clicked the update button.
        </p>
      </section>

      <section className="card">
        <h2>Gotchas and common interview questions</h2>
        <table>
          <tbody>
            {GOTCHAS.map(([q, a]) => (
              <tr key={q}><td style={{ width: '32%' }}><b>{q}</b></td><td>{a}</td></tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="card">
        <h2>Beyond caching</h2>
        <table>
          <tbody>
            {OTHER_USES.map(([name, what]) => (
              <tr key={name}><td style={{ width: '32%' }}><b>{name}</b></td><td>{what}</td></tr>
            ))}
          </tbody>
        </table>
      </section>
    </main>
  );
}
