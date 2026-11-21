import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { Router } from 'express';

const DEMO_DIR = path.join(import.meta.dirname, 'demo');
const ACCENTS = ['#6d28d9', '#0891b2', '#db2777', '#ea580c', '#16a34a'];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// In-memory "deployment" state. Restarting the backend resets it to v1.
const lab = { version: 1, down: false };
const versionTag = () => `v${lab.version}`;
const accent = () => ACCENTS[(lab.version - 1) % ACCENTS.length];

const ARTICLES = [
  {
    title: 'Service workers explained in one sentence',
    summary: 'A script the browser runs next to your page that can answer every request the page makes.',
    body: [
      'A service worker is a JavaScript file that sits between your pages and the network. Every request a controlled page makes (HTML, CSS, images, fetch calls) is handed to the worker as a fetch event first.',
      'The worker decides: answer from Cache Storage, go to the network, or build a response from scratch. That one capability is what makes offline apps, instant repeat loads and PWAs possible.',
    ],
  },
  {
    title: "Why your users still see last week's version",
    summary: 'A new service worker installs, then waits until every tab using the old one is closed.',
    body: [
      'The browser checks sw.js on every navigation. If even one byte changed, it installs the new worker, but it does not let it take over: the old worker keeps controlling open tabs so a page never runs half old, half new code.',
      'The new worker sits in the "waiting" state until all tabs are closed, or until you call skipWaiting(). Most apps show a "New version available, reload?" banner, like this demo.',
    ],
  },
  {
    title: 'Cache first, network first or stale-while-revalidate?',
    summary: 'Pick a strategy per type of request, not one for the whole app.',
    body: [
      'Versioned assets that never change under the same URL: cache first. Pages and data that should be fresh but still work offline: network first. Content where instant beats perfectly fresh: stale-while-revalidate.',
      'This demo uses all three: the app shell is cache first, articles are network first, and the headlines API is stale-while-revalidate.',
    ],
  },
  {
    title: 'The update check: how browsers find a new sw.js',
    summary: 'On navigation, on registration.update(), and at least every 24 hours.',
    body: [
      'Browsers re-download sw.js when you navigate to a page in its scope, when a push or sync event fires, and when you call registration.update(). The HTTP cache is bypassed for the script by default, so a long max-age cannot freeze your app.',
      'The comparison is byte by byte. That is why build tools put a version or a hash of the precached files inside sw.js.',
    ],
  },
  {
    title: 'Offline is a feature, not an error page',
    summary: 'Precache an offline page at install time and serve it when the network fails.',
    body: [
      'The install event is your one chance to download everything the app needs to start with no network. If any file fails, the whole install fails and the old worker stays in charge, so you never end up with half a cache.',
      'Then, in the fetch handler, catch network errors and fall back to a cached copy, or to a friendly offline page.',
    ],
  },
];

async function sendTemplate(res, file, type) {
  const source = await readFile(path.join(DEMO_DIR, file), 'utf8');
  res.type(type).send(source.replaceAll('{{VERSION}}', versionTag()).replaceAll('{{ACCENT}}', accent()));
}

const escapeHtml = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function articlePage(id, article) {
  const time = new Date().toLocaleTimeString('en-GB');
  return `<!doctype html>
<html lang="en" data-version="${versionTag()}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <link rel="icon" href="data:,">
  <title>${escapeHtml(article.title)} · Offline Daily</title>
  <link rel="stylesheet" href="app.css">
</head>
<body>
  <header class="app-bar"><a href="./">📰 <b>Offline Daily</b></a></header>
  <main class="article">
    <p><a href="./">← All headlines</a></p>
    <h1>${escapeHtml(article.title)}</h1>
    ${article.body.map((p) => `<p>${escapeHtml(p)}</p>`).join('\n    ')}
    <p class="stamp">Article #${id} · rendered by the server at <b>${time}</b> · <span id="controlled"></span></p>
    <p class="hint">Open this article once while online, then go offline and open it again: it comes from the
      <code>offline-daily-pages</code> cache (network first). An article you have never opened shows the offline page instead.</p>
  </main>
  <script>
    document.getElementById('controlled').textContent = navigator.serviceWorker?.controller
      ? 'this page is controlled by a service worker'
      : 'no service worker controls this page';
  </script>
</body>
</html>`;
}

export const serviceWorkersRouter = Router();

// No HTTP caching anywhere: every speed-up and every offline success comes from the service worker.
serviceWorkersRouter.use((_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

serviceWorkersRouter.get('/', (req, res) => res.redirect(`${req.baseUrl}/demo/`));

/* Lab controls (the service worker never intercepts /__lab/, so they always reach the server). */
serviceWorkersRouter.get('/demo/__lab/state', (_req, res) => res.json({ version: versionTag(), down: lab.down }));

serviceWorkersRouter.post('/demo/__lab/deploy', (_req, res) => {
  lab.version += 1;
  res.json({ version: versionTag(), down: lab.down });
});

serviceWorkersRouter.post('/demo/__lab/outage', (req, res) => {
  lab.down = Boolean(req.body?.down);
  res.json({ version: versionTag(), down: lab.down });
});

// Simulated outage: everything else answers 503, including sw.js itself.
serviceWorkersRouter.use('/demo', (_req, res, next) => {
  if (!lab.down) return next();
  res.status(503).type('html').send('<h1>503 Service Unavailable</h1><p>Simulated outage (Offline Daily lab).</p>');
});

serviceWorkersRouter.get('/demo', (req, res) => {
  // The page registers "sw.js" relative to its own URL, so it must live at /demo/ (with the slash).
  if (!req.originalUrl.split('?')[0].endsWith('/')) return res.redirect(`${req.baseUrl}/demo/`);
  return sendTemplate(res, 'index.html', 'html');
});

const FILES = {
  'sw.js': 'text/javascript',
  'app.js': 'text/javascript',
  'app.css': 'text/css',
  'offline.html': 'html',
};

serviceWorkersRouter.get('/demo/:file', async (req, res, next) => {
  const { file } = req.params;
  if (file === 'article.html') {
    const id = Number(req.query.id);
    const article = ARTICLES[id - 1];
    if (!article) return res.status(404).type('html').send('<h1>404</h1><p>No such article.</p>');
    await sleep(400);
    return res.type('html').send(articlePage(id, article));
  }
  if (!FILES[file]) return next();
  return sendTemplate(res, file, FILES[file]);
});

// Deliberately slow, so the difference between "from the service worker's cache" and "from the network" is obvious.
serviceWorkersRouter.get('/demo/api/headlines', async (_req, res) => {
  await sleep(1000);
  res.json({
    servedAt: new Date().toISOString(),
    serverVersion: versionTag(),
    headlines: ARTICLES.map(({ title, summary }, i) => ({ id: i + 1, title, summary })),
  });
});
