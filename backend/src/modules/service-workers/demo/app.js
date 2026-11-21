// Offline Daily: page-side code. Part of the app shell (precached by sw.js).
const $ = (selector) => document.querySelector(selector);
const SHELL_VERSION = document.documentElement.dataset.version;
const supported = 'serviceWorker' in navigator;

let registration = null;
let userAskedForUpdate = false;
const tracked = new WeakSet();
let logEntries = [];

/* ------------------------------------------------------------------ */
/* Event log (page events + messages posted by the service worker)      */
/* ------------------------------------------------------------------ */
function addLog({ id, icon, text, time = Date.now(), who }) {
  if (logEntries.some((e) => e.id === id)) return;
  // Newest first. History replayed by the worker can be older than what the page already logged.
  logEntries = [...logEntries, { id, icon, text, time, who }].sort((a, b) => b.time - a.time).slice(0, 80);
  $('#log').replaceChildren(
    ...logEntries.map((e) => {
      const li = document.createElement('li');
      li.innerHTML = '<span class="icon"></span><span><span class="who"></span> <span class="muted"></span> <span class="text"></span></span>';
      li.querySelector('.icon').textContent = e.icon;
      li.querySelector('.who').textContent = e.who;
      li.querySelector('.muted').textContent = new Date(e.time).toLocaleTimeString();
      li.querySelector('.text').textContent = e.text;
      return li;
    }),
  );
}

let pageSeq = 0;
const pageLog = (icon, text) => addLog({ id: `page-${++pageSeq}`, icon, text, who: 'PAGE' });

/* ------------------------------------------------------------------ */
/* Status                                                               */
/* ------------------------------------------------------------------ */
// Ask a worker for its VERSION over a MessageChannel (works for installing, waiting and active workers).
function askVersion(worker) {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => resolve('?'), 1000);
    channel.port1.onmessage = (event) => {
      clearTimeout(timer);
      resolve(event.data.version);
    };
    worker.postMessage({ type: 'GET_VERSION' }, [channel.port2]);
  });
}

async function describe(worker) {
  if (!worker) return '–';
  return `${await askVersion(worker)} <span class="badge">${worker.state}</span>`;
}

async function renderStatus() {
  const rows = [];
  if (!supported) {
    $('#status').innerHTML = '<dt>Supported?</dt><dd><span class="badge err">No</span> Service workers need HTTPS or localhost.</dd>';
    for (const id of ['#register', '#update', '#unregister']) $(id).disabled = true;
    return;
  }

  registration = (await navigator.serviceWorker.getRegistration()) ?? null;
  if (registration) track(registration);
  const controller = navigator.serviceWorker.controller;

  rows.push([
    'This page',
    controller
      ? `<span class="badge ok">controlled</span> by ${await askVersion(controller)}`
      : '<span class="badge err">not controlled</span> loaded straight from the network',
  ]);
  rows.push(['App shell', `${SHELL_VERSION} <span class="muted small">(the HTML/CSS you are looking at)</span>`]);
  if (registration) {
    rows.push(['Scope', `<code>${new URL(registration.scope).pathname}</code>`]);
    rows.push(['Installing', await describe(registration.installing)]);
    rows.push(['Waiting', await describe(registration.waiting)]);
    rows.push(['Active', await describe(registration.active)]);
  } else {
    rows.push(['Registration', 'none yet']);
  }
  $('#status').innerHTML = rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');

  $('#register').disabled = Boolean(registration);
  $('#update').disabled = !registration;
  $('#unregister').disabled = !registration;

  // Only offer the update when a NEW worker is waiting AND this page is run by an older one.
  const showBanner = Boolean(registration?.waiting && controller);
  $('#update-banner').hidden = !showBanner;
  if (showBanner) $('#waiting-version').textContent = await askVersion(registration.waiting);
}

function track(reg) {
  if (tracked.has(reg)) return;
  tracked.add(reg);
  reg.addEventListener('updatefound', () => {
    const worker = reg.installing;
    pageLog('🆕', 'updatefound: the browser found a different sw.js and started installing it');
    worker?.addEventListener('statechange', () => {
      pageLog('🔁', `new worker is now "${worker.state}"`);
      renderStatus();
      refreshCaches();
    });
    renderStatus();
  });
}

/* ------------------------------------------------------------------ */
/* Buttons                                                              */
/* ------------------------------------------------------------------ */
$('#register').addEventListener('click', async () => {
  // Some embedded/automated browsers (e.g. editor preview panes) silently block service workers: register() never settles.
  const stuck = setTimeout(() => pageLog('⚠️', 'register() has not finished after 5s. This browser may block service workers: open the demo in a regular Chrome/Edge/Firefox window.'), 5000);
  try {
    // Real apps do this on every page load, usually inside window.addEventListener('load', ...).
    const reg = await navigator.serviceWorker.register('sw.js', { scope: './' });
    pageLog('📝', `navigator.serviceWorker.register('sw.js') → scope ${new URL(reg.scope).pathname}`);
    track(reg);
  } catch (err) {
    pageLog('❌', `register() failed: ${err.message}`);
  } finally {
    clearTimeout(stuck);
  }
  renderStatus();
});

$('#update').addEventListener('click', async () => {
  pageLog('🔎', 'registration.update(): re-download sw.js and compare it byte by byte');
  try {
    await registration.update();
    if (!registration.installing && !registration.waiting) pageLog('👌', 'sw.js is unchanged: nothing to install');
  } catch (err) {
    pageLog('❌', `update() failed: ${err.message}`);
  }
  renderStatus();
});

$('#apply-update').addEventListener('click', () => {
  userAskedForUpdate = true;
  pageLog('📨', 'postMessage({ type: "SKIP_WAITING" }) to the waiting worker');
  registration.waiting.postMessage({ type: 'SKIP_WAITING' });
});

$('#unregister').addEventListener('click', async () => {
  await registration.unregister();
  const names = await caches.keys();
  await Promise.all(names.map((name) => caches.delete(name)));
  pageLog('🧹', `unregister() and deleted ${names.length} cache(s). This page stays controlled until you reload it.`);
  renderStatus();
  refreshCaches();
});

/* ------------------------------------------------------------------ */
/* Messages from the service worker                                     */
/* ------------------------------------------------------------------ */
if (supported) {
  navigator.serviceWorker.addEventListener('message', (event) => {
    const { type, entry, entries } = event.data ?? {};
    const show = (e) => addLog({ ...e, who: `SW ${e.version}` });
    if (type === 'SW_LOG') {
      show(entry);
      refreshCachesSoon();
    } else if (type === 'SW_LOG_HISTORY') {
      entries.forEach(show);
    }
  });
  navigator.serviceWorker.startMessages();

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (userAskedForUpdate) {
      pageLog('🔃', 'controllerchange: the new version took over. Reloading to get its app shell.');
      window.location.reload();
      return;
    }
    pageLog('🎮', 'controllerchange: a service worker now controls this page (clients.claim()). No reload needed.');
    renderStatus();
  });
}

/* ------------------------------------------------------------------ */
/* Cache Storage inspector                                              */
/* ------------------------------------------------------------------ */
const relative = (url) => {
  const u = new URL(url);
  return u.pathname.replace(/^.*\/demo\//, './') + u.search;
};

async function refreshCaches() {
  const names = await caches.keys();
  if (!names.length) {
    $('#caches').innerHTML = '<p class="muted">(no caches for this origin yet)</p>';
    return;
  }
  const blocks = await Promise.all(
    names.sort().map(async (name) => {
      const keys = await (await caches.open(name)).keys();
      const items = keys.map((r) => `<li>${relative(r.url)}</li>`).join('') || '<li class="muted">(empty)</li>';
      return `<div class="cache">🗄️ <b>${name}</b> <span class="muted">(${keys.length})</span><ul>${items}</ul></div>`;
    }),
  );
  $('#caches').innerHTML = blocks.join('');
}

let cachesTimer;
function refreshCachesSoon() {
  clearTimeout(cachesTimer);
  cachesTimer = setTimeout(refreshCaches, 300);
}

/* ------------------------------------------------------------------ */
/* Lab controls (server state)                                          */
/* ------------------------------------------------------------------ */
let server = null;

async function refreshServer() {
  try {
    server = await (await fetch('__lab/state')).json();
    $('#server').innerHTML = `The server now ships <b>${server.version}</b> of sw.js and the app shell. Status: ${
      server.down ? '<span class="badge err">down (503)</span>' : '<span class="badge ok">up</span>'
    }`;
    $('#outage').textContent = server.down ? '✅ Bring the server back' : '🔌 Take the server down';
  } catch {
    server = null;
    $('#server').innerHTML = '<span class="badge err">unreachable</span> The network is offline (or the backend is stopped).';
  }
}

$('#deploy').addEventListener('click', async () => {
  const { version } = await (await fetch('__lab/deploy', { method: 'POST' })).json();
  pageLog('🚀', `Deployed ${version} on the server (new sw.js + new app shell colour). Reload the page or click "Check for updates".`);
  refreshServer();
});

$('#outage').addEventListener('click', async () => {
  const down = !server?.down;
  await fetch('__lab/outage', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ down }) });
  pageLog(down ? '🔌' : '✅', down ? 'Server is down: every request now gets a 503.' : 'Server is back up.');
  refreshServer();
});

/* ------------------------------------------------------------------ */
/* The app itself: headlines                                            */
/* ------------------------------------------------------------------ */
function age(iso) {
  const seconds = Math.round((Date.now() - new Date(iso)) / 1000);
  return seconds < 60 ? `${seconds}s ago` : `${Math.round(seconds / 60)} min ago`;
}

async function loadHeadlines() {
  const start = performance.now();
  $('#headline-meta').textContent = '⏳ Loading headlines…';
  try {
    const response = await fetch('api/headlines');
    const ms = Math.round(performance.now() - start);
    const source = response.headers.get('X-SW-Source');
    if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error ?? `HTTP ${response.status}`);
    const data = await response.json();

    $('#headlines').innerHTML = data.headlines
      .map((h) => `<li><a href="article.html?id=${h.id}">${h.title}</a><p>${h.summary}</p></li>`)
      .join('');

    const badge = source === 'cache'
      ? '<span class="badge ok">⚡ service worker cache</span>'
      : source === 'network'
        ? '<span class="badge">🌐 network via the service worker</span>'
        : '<span class="badge">🌐 network, no service worker</span>';
    $('#headline-meta').innerHTML = `${badge} in <b>${ms}ms</b> · the server generated this copy at ${new Date(data.servedAt).toLocaleTimeString()} (${age(data.servedAt)})`;
  } catch (err) {
    $('#headline-meta').innerHTML = `<span class="badge err">❌ ${err.message}</span>`;
  }
}

$('#refresh').addEventListener('click', loadHeadlines);
$('#refresh-caches').addEventListener('click', refreshCaches);
$('#clear-log').addEventListener('click', () => {
  logEntries = [];
  $('#log').replaceChildren();
});

/* ------------------------------------------------------------------ */
/* Start                                                                */
/* ------------------------------------------------------------------ */
pageLog('📄', navigator.serviceWorker?.controller
  ? `Page loaded (app shell ${SHELL_VERSION}) through the service worker.`
  : `Page loaded (app shell ${SHELL_VERSION}) straight from the network: no service worker controls it.`);
navigator.serviceWorker?.controller?.postMessage({ type: 'GET_LOG' });
renderStatus();
refreshServer();
if ('caches' in window) refreshCaches();
loadHeadlines();
