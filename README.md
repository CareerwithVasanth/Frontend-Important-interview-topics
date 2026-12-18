# Web Fundamentals Lab

An end-to-end **React (Vite) + Node (Express)** playground for learning how the web works: browser storage (cookies, IndexedDB, Cache Storage), Core Web Vitals, micro frontends, service workers, React lazy loading, React refs (`forwardRef` & `useImperativeHandle`) and system design (client–server communication patterns) today, with caching, CORS, and more to come.

```
web-fundamentals-lab/
├── package.json            # npm workspaces + `npm run dev` runs everything
├── backend/                # Express API on http://localhost:4000
│   └── src/
│       ├── server.js       # CORS (credentials), cookie-parser, module mounting
│       ├── config.js
│       ├── middleware/requestLogger.js   # prints Cookie / Set-Cookie per request
│       └── modules/
│           ├── index.js    # ← register new backend labs here
│           ├── cookies/routes.js
│           ├── communication-patterns/
│           │   ├── ticker.js     # the shared live price every pattern watches (auto-publishes every 3–8s)
│           │   ├── routes.js     # /ticker, /long-poll, /events (SSE) + server controls (publish, auto, drop)
│           │   └── websocket.js  # `ws` server on the same port (/api/communication-patterns/ws), chat + price push
│           ├── storage/routes.js   # slow feed API + slow photos (no-store) for the IndexedDB / Cache Storage demos
│           ├── web-vitals/
│           │   ├── routes.js   # slow assets (?delay=ms), no-store, serves pages/
│           │   └── pages/      # plain HTML good/bad demo pairs (lcp, cls, inp)
│           ├── service-workers/
│           │   ├── routes.js   # serves demo/ at /service-workers/demo/, deploy/outage lab controls, slow headlines API
│           │   └── demo/       # "Offline Daily": sw.js (the worker), app.js (the page), index/offline.html, app.css
│           └── micro-frontends/
│               ├── routes.js   # serves shell/ at /micro-frontends
│               ├── teams.js    # starts the team servers on :4001 (products) and :4002 (cart)
│               ├── shell/      # container pages: iframes, web-components, import-maps (+ shared/)
│               └── teams/      # each team's code: core.js + iframe / element / esm adapters
├── module-federation/      # Module Federation demo: three separate Vite apps
│   ├── host/               # shell on :5180
│   ├── products/           # remote on :5181 (exposes ./ProductList)
│   ├── cart/               # remote on :5182 (exposes ./CartPanel)
│   └── lab-ops-plugin.mjs  # outage switch for the remotes' Vite servers
└── frontend/               # React app on http://localhost:5173
    └── src/
        ├── lib/api.js      # fetch wrapper + transport/credentials switch
        └── labs/
            ├── registry.js # ← register new frontend labs here
            ├── storage/    # Storage lab: overview + tabs
            │   ├── cookies/        # Cookies demo UI
            │   ├── indexeddb/      # Social feed backed by IndexedDB (feedDb.js = data layer)
            │   └── cache-storage/  # Photo gallery backed by the Cache API
            ├── web-vitals/ # Web Vitals lab UI (links out to the demo pages)
            ├── service-workers/ # Service Workers chapter (links out to the Offline Daily demo)
            ├── micro-frontends/ # Micro Frontends lab UI (links out to the demo shops)
            ├── system-design/ # System Design lab: overview + chapters
            │   └── communication-patterns/ # 5 patterns + race (transports.js = one hook per pattern, useWire.js = stats + timeline)
            └── react/      # React lab: overview + chapters
                ├── lazy-loading/   # React.lazy + Suspense + code splitting (chunkTracker.js = chunk log)
                │   ├── pages/      # mini app routes, each one its own lazy chunk
                │   ├── widgets/    # eager QuickStats vs lazy BigDataTable, FlakyWidget for error handling
                │   └── logic/      # plain JS (no React) split with import(): statistics.js, a polyfill
                └── forward-ref/    # forwardRef & useImperativeHandle (ForwardRefLab.jsx = the chapter)
                    └── components/ # TextInputs.jsx (plain / forwardRef / handle / React 19 ref prop), RealWorld.jsx (form + scroll list)
```

## Run it

```bash
npm install
npm run dev        # API on :4000 (+ team servers :4001/:4002), web on :5173, Module Federation on :5180-5182
```

Open http://localhost:5173/storage/cookies (the old `/cookies` URL redirects there). Keep **DevTools → Application → Cookies** and **Network** open, and watch the backend terminal. It logs the raw `Cookie` and `Set-Cookie` headers for every request.

Optional: `cp backend/.env.example backend/.env` to change the port, allowed origins, or cookie secret.

## Storage lab

Open http://localhost:5173/storage. The overview compares cookies, localStorage, sessionStorage, IndexedDB and Cache Storage, and shows how much storage this origin is using. Each storage type has its own tab.

### Cookies

#### Transport switch (top of the page)

| Mode | Frontend calls | What it demonstrates |
|------|----------------|----------------------|
| Same-origin (Vite proxy) | `/api/...` on :5173, proxied to :4000 | Production-like same-origin setup, no CORS |
| Cross-origin, same-site | `http://localhost:4000` | Different port means different **origin** but the same **site**. Needs `Access-Control-Allow-Credentials` and `credentials: 'include'`. |
| Cross-site | `http://127.0.0.1:4000` | Different **site**: a separate cookie jar, and `SameSite=Lax/Strict` cookies are blocked |

The `credentials` dropdown (`include` / `same-origin` / `omit`) shows how `fetch` decides whether to send and store cookies.

#### Scenarios

1. **Server view**: `GET /api/cookies/inspect` echoes the `Cookie` header the browser sent.
2. **Attribute playground**: `POST /api/cookies/set` / `clear` with any combination of `HttpOnly`, `Secure`, `SameSite`, `Max-Age`, `Path`, and signed. Presets include an invalid `SameSite=None` without `Secure`.
3. **Login session**: `alice/password123` or `bob/hunter2`. This is an HttpOnly `sid` cookie backed by an in-memory session store. It covers login, `/me`, and logout, plus session rotation on login.
4. **Path scoping**: a cookie that is only sent to `/api/cookies/scoped/*`. Clearing it with the wrong `Path` silently fails.
5. **Signed cookies**: an HMAC-signed `role` cookie. You can tamper with it from JS and watch the server reject it.

The right column shows `document.cookie` live (HttpOnly cookies never appear there) and a request log.

#### Guided walkthrough

1. Log in through the proxy. `sid` is in DevTools but not in `document.cookie`, yet `/me` works.
2. Switch to **Cross-origin, same-site**. The same cookies are still sent, because cookies are scoped by host and ignore the port.
3. Set credentials to **omit**. No `Cookie` header is sent, and `/me` returns 401.
4. Switch to **Cross-site**. Inspect shows an empty jar, and login "succeeds" but `/me` returns 401 because `SameSite=Lax` blocked the cookie. Use the playground preset `SameSite=None; Secure` and inspect again.
5. Restart the backend. The browser still has `sid`, but the server has forgotten the session, so `/me` returns 401.

> Browser note: third-party cookie settings (Incognito, Safari ITP, Firefox ETP) can block even `SameSite=None; Secure` cookies in cross-site mode. Try the same steps in different browsers and compare.

### IndexedDB: an offline-first social feed

http://localhost:5173/storage/indexeddb. `GET /api/storage/feed` is deliberately slow (about 1.5s) and sends `no-store`, so any speed-up comes from IndexedDB alone. The page uses the **cache, then network** pattern: show posts from IndexedDB right away, fetch fresh posts in the background, save them, and update the screen.

1. On the first visit the feed is empty for about 1.5s, then posts appear and are saved to the `posts` store.
2. Click **Reopen app**. Posts appear in a few milliseconds from IndexedDB, then new ones (a new post is created every 20s) slide in with a "new" badge.
3. Tick **Simulate offline** and reopen. The feed still works.
4. Like a post. The like is saved in the `likes` store and survives a page reload.
5. Filter by author. This reads through the `by_author` index without using the network.
6. Open **DevTools → Application → IndexedDB → social-feed-lab** to see the stores, then click **Delete database** to start over.

### Cache Storage: a photo gallery

http://localhost:5173/storage/cache-storage. Each photo (`/api/storage/photos/<n>.svg`) takes about 1.2s and shows the time the server rendered it.

1. In **Network only** mode, every reload waits about 1.2s per photo and the render time changes each time.
2. Switch to **Cache first**. The first load goes to the network and the response is saved with `cache.put()`. After that, photos load in a few milliseconds and the render time stays the same, because it is the exact stored response.
3. Tick **Simulate offline**. Cached photos still load and uncached ones fail.
4. Use the inspector to see and delete entries, or click **Deploy v2** to create a new cache version and delete the old one, as a Service Worker does on `activate`.

## Web Vitals lab

Open http://localhost:5173/web-vitals. Each metric has a **bad** and a **good** plain HTML page served by Node at `http://localhost:4000/web-vitals/<name>.html`. They use the same server, the same assets, and the same delays. Only the frontend code differs.

**Why aren't they React routes?** Web Vitals are measured once per full page load. Client-side navigation inside the React app would keep the first page's numbers.

**How to measure:** open a demo, then open **Chrome DevTools → Performance**. The *Local metrics* panel shows live LCP, CLS and INP. Reload with DevTools open for LCP and CLS, and interact with the page for INP. The backend sends `Cache-Control: no-store` and uses `?delay=ms` endpoints, so every reload is a reproducible cold load with no throttling needed.

| Demo | Bad page | Good page | Typical result (bad → good) |
|------|----------|-----------|-----------------------------|
| LCP | Render-blocking CSS (2s) → JS fetches `api/hero` (1s) → lazy `<img>` (1.2s) | Inline critical CSS, non-blocking stylesheet, `<img fetchpriority="high">` in the HTML | ~4.2s → ~1.2s |
| CLS | `<img>` without `width`/`height`, banner injected above content | `width`/`height` on `<img>`, `min-height` slot for the banner | ~0.32 → 0 |
| INP | 500ms of synchronous work before updating the UI | UI updated first, same work in 10ms chunks with `scheduler.yield()` | ~520ms → ~25ms |

Tips: don't click or scroll during LCP/CLS demos, because input stops LCP and excuses shifts. On the INP pages, the "heartbeat" square is driven by `requestAnimationFrame`, so it visibly freezes while the main thread is blocked.

Thresholds (75th percentile of real users): LCP ≤ 2.5s good / > 4s poor · INP ≤ 200ms / > 500ms · CLS ≤ 0.1 / > 0.25.

## Micro Frontends lab

Open http://localhost:5173/micro-frontends. A tiny shop is built by three "teams" that deploy independently: the **shell** (platform team), **Products** and **Cart**. The same shop is composed four ways. Each team really runs on its own origin, so CORS, isolation and failures behave like a real deployment.

| Team | Iframes / Web Components / import maps | Module Federation |
|------|-----------------------------------------|-------------------|
| Shell | `http://localhost:4000/micro-frontends/*.html` | `http://localhost:5180` (host) |
| Products | `http://localhost:4001` (Express, started by the backend) | `http://localhost:5181` (Vite remote) |
| Cart | `http://localhost:4002` (Express, started by the backend) | `http://localhost:5182` (Vite remote) |

Each team's code (`backend/src/modules/micro-frontends/teams/<team>/core.js`) is shipped through three adapters, so you can compare the same feature under different integration contracts: `iframe.js` (a page), `element.js` (a Custom Element) and `esm.js` (an ES module exporting `mount(el, props)`).

| Demo | How it composes | Communication | CSS | Failure handling |
|------|-----------------|---------------|-----|------------------|
| [Iframes](http://localhost:4000/micro-frontends/iframes.html) | `<iframe src="http://localhost:4001/iframe.html">` | `postMessage` relayed by the shell, with `event.origin` checks. Iframes also report their height. | Fully isolated | `ready` handshake + 3s timeout (the shell can't see an iframe's HTTP status) |
| [Web Components](http://localhost:4000/micro-frontends/web-components.html) | `<script type="module" src=".../element.js">` + `<team-products>` | Attributes down (`currency`), composed DOM events up (`add-to-cart`), public method (`cart.add()`) | Shadow DOM | `<script onerror>` + `:not(:defined)` placeholder |
| [Import maps](http://localhost:4000/micro-frontends/import-maps.html) | `import('@team/cart')` resolved by `<script type="importmap">` | Shared `@shop/event-bus` module: one URL = one instance for everyone | **None**: Cart's global `h2`/`button` rules restyle the shell and Products | `try/catch` around `import()` |
| [Module Federation](http://localhost:5180) | `@module-federation/vite`: host `remotes` → remote `exposes` via `remoteEntry.js` | React props/callbacks (one React tree, shell owns state) | None, each team scopes its own (inline styles here) | `React.lazy` + `<Suspense>` + an error boundary per slot |

**Lab controls** at the bottom of every demo page link to the other demos, show each team server's status, and toggle a **simulated outage**: that server answers `503` for everything until it's restored. There's also a **shell event log** that shows every message and event the shell sees.

### Guided walkthrough

1. **Iframes:** add items and follow the log: Products → `postMessage` → shell → `postMessage` → Cart. In the Network tab, each iframe loads its own document, scripts and styles. Simulate a Cart outage: the iframe still "loads" (it shows the 503 text), and only the missing handshake tells the shell something is wrong.
2. **Web Components:** in DevTools → Elements, expand each `#shadow-root`. The teams' bare `h2`/`button` styles don't collide with each other or with the shell's purple buttons. Change the currency: the shell only calls `setAttribute`.
3. **Import maps:** both badges show the same `bus #id`, so they share one module instance. Then look at the headings: everything is orange, because Cart's global stylesheet loaded last. Open the "import map on this page" panel. Shipping a new version of a team means changing one URL there.
4. **Module Federation:** the **Shared dependencies** table reads `globalThis.__FEDERATION__`. Every app offers React 19, but they all use the shell's copy, so the remote fallbacks are never downloaded. Open http://localhost:5181 or http://localhost:5182 to see each remote running standalone, the way its team develops it.
5. **Independent deploys:** change `version: '1.0.0'` in `teams/cart/core.js` (or in `module-federation/cart/src/CartPanel.jsx`) and reload the shell. The shell's code didn't change. Team servers send `Cache-Control: no-store`, so every reload is a fresh "deployment".
6. **CORS:** remove the `Access-Control-Allow-Origin` header in `teams.js`. The iframes demo keeps working, but Web Components and import maps break, because module scripts are always fetched in CORS mode. (The lab controls' status check will also report the team as unreachable.)

`npm run dev:mf` starts only the three Module Federation apps. To try production builds, run `npm run build -w mf-products -w mf-cart -w mf-host`, then `npm run preview` in each of those workspaces. They use the same ports, and the outage switch works there too.

## Service Workers lab

Open http://localhost:5173/service-workers for the chapter: what a service worker is, the lifecycle (`register` → `install` → `waiting` → `activate` → `fetch`), the code, and common gotchas. The hands-on example is **Offline Daily**, a small news app at http://localhost:4000/service-workers/demo/ with a real `sw.js`. It lives on :4000, so its worker can never intercept the React app on :5173. Open it in a regular browser window, because some editor preview browsers block service workers.

| Request | Strategy |
|---------|----------|
| App shell (`./`, `app.css`, `app.js`, `offline.html`) | Cache first, precached in `install` into `offline-daily-shell-<version>` |
| Articles (`article.html?id=n`) | Network first, falls back to the saved copy, then to `offline.html` |
| `api/headlines` (~1s) | Stale-while-revalidate |

The page shows the worker's status (installing / waiting / active), the caches, and a live log of every request the worker handles. The lab controls are `POST __lab/deploy` (bumps the version inside `sw.js` and the app shell's accent colour) and `POST __lab/outage` (every request answers 503). The server state is in memory, so restarting the backend resets it to v1.

1. Before you register, headlines take ~1s and the page is **not controlled**.
2. Click **Register sw.js**. The log shows `install` and `activate`, then `clients.claim()` takes over the page without a reload.
3. Refresh headlines twice: the first goes to the network (~1s), the second comes from the cache in a few ms.
4. Open an article, then take the server down (or use DevTools → Application → Service workers → **Offline**) and reload. The home page and that article still work. Any other article shows `offline.html`.
5. Click **Deploy a new version** and reload. The page keeps the old version and colour, and a banner says v2 is **waiting**.
6. Click **Update & reload**. `SKIP_WAITING` → `activate` deletes `offline-daily-shell-v1` → the page reloads with the new colour.

## React lab

Open http://localhost:5173/react. The first chapter, **Lazy loading & code splitting** (http://localhost:5173/react/lazy-loading), explains `React.lazy()`, `<Suspense fallback>` and dynamic `import()`, then lets you watch every chunk arrive. It runs entirely in the frontend, so the backend is not needed.

Every lazy module goes through a small `track()` wrapper (`chunkTracker.js`) that writes the **chunk log** on the right: ⬇️ when `import()` is called, ✅ when it resolves, ♻️ when it is called again for a module that is already loaded. A **simulated network delay** (default 1s, clearly labelled as fake) holds the promise back so the Suspense fallback is visible on localhost. The real `import()` still starts at once, so each ⬇️ line matches a request in the Network tab at the same moment.

| Demo | What is lazy | What it shows |
|------|--------------|---------------|
| Route-based splitting | The four pages of a mini app (Home / Dashboard / Reports / Settings) at `/react/lazy-loading/*` | One chunk per route, loaded on first visit only. Dashboard and Reports share `salesData.js`, which becomes a shared chunk. Settings has a named export mapped to `{ default }`. Options: **prefetch on hover** and **show the fallback on navigation** (untick it to see `startTransition` keep the old page) |
| Component-based splitting | `BigDataTable` (~150 KB, 2,500 rows built into the module) | Loaded on the first click only, next to an eagerly imported `QuickStats` that never makes a request |
| Plain JavaScript (no UI logic) | `logic/statistics.js` and `logic/structuredClonePolyfill.js` | Code splitting is a bundler feature, not a React one. An ordinary function calls `import()` (no `lazy()`, no `<Suspense>`, no state) and prints the result to the log and the console. The polyfill is imported only when feature detection fails, so modern browsers never request it |
| Failed chunk | `FlakyWidget` | Tick **Simulate a failed download**: an error boundary shows the error and a **Retry** that creates a new `lazy()` component |

1. Open **DevTools → Network**, filter **JS**, reload the page, then clear the list.
2. Click **Dashboard**: the fallback shows, the log says ⬇️ then ✅, and Network gets `Dashboard.jsx` and `salesData.js`. Click **Reports**: only `Reports.jsx` is requested.
3. Go back to **Home** and then **Dashboard** again. No fallback, no log line, no request: a module is downloaded once and stays in the module map until a page reload.
4. Show, hide and show **BigDataTable**. One request the first time, none after that.
5. Reload, tick **Prefetch on hover**, untick **Show the fallback on navigation**, hover **Settings**, wait, then click. The request happened on hover, and the click shows ♻️ and the page instantly.

**Dev vs production:** `vite dev` does not bundle, so Network shows one request per source file (`Dashboard.jsx`, `salesData.js`). To see real chunks:

```bash
npm run build -w frontend      # frontend/dist/assets: index-[hash].js plus Home-, Dashboard-, Reports-, Settings-,
                               # BigDataTable-, FlakyWidget-, statistics-, structuredClonePolyfill-
                               # and a shared salesData-[hash].js chunk
npm run preview -w frontend    # serves dist/ on http://localhost:4173
```

Then open http://localhost:4173/react/lazy-loading and repeat the steps: Dashboard now loads `Dashboard-[hash].js` and `salesData-[hash].js` together (Vite preloads a chunk's dependencies in parallel), and Reports loads only `Reports-[hash].js`.

### forwardRef & useImperativeHandle

The second chapter (http://localhost:5173/react/forward-ref) shows what a parent can do with a `ref` to a child component. Every button is something the **parent** does with its ref, and the **ref log** on the right shows it (👆), what ran inside the child (🧩) and any error (❌). Frontend only, no backend needed.

| Demo | Child component | What it shows |
|------|-----------------|---------------|
| 1 · The problem | `PlainInput`, a plain function component | `ref.current` stays `null` and `.focus()` throws. A function component has no instance, so the ref goes nowhere unless the component attaches it (React 19 passes it as `props.ref`, React 18 dropped it with a warning) |
| 2 · `forwardRef` | `ForwardedInput` | The parent gets the whole `HTMLInputElement` (400+ properties). 😬 buttons change its outline, `value` and `disabled` behind React's back: the box and the React-state badge disagree, and **Re-render child** shows React overwriting the parent's value |
| 3 · `useImperativeHandle` | `HandleInput` | `ref.current` is only `{ focus, clear, isValid }`. `style` and `remove()` throw a `TypeError`. Changing the `maxLength` prop (a dependency) logs 🔁 a new handle |
| 4 · Real-world | `FormSection`, `ScrollableList` | The page calls `validate()` / `getValues()` / `reset()` and `scrollToItem(42)` without knowing the inputs or the `<div>` structure inside |
| 5 · React 19 | `PropRefInput` | No `forwardRef`: `ref` is a regular prop, and `useImperativeHandle` works the same |

1. Open **DevTools → Console** and click **Inspect ref.current** in demos 2 and 3: a full DOM node vs a plain object with three methods.
2. In demo 2, type something, click **😬 value = …** (the badge still shows your text), then **Re-render child** (the box goes back to your text).
3. In demo 3, try **❌ style.outline** and **❌ remove()**, then switch **maxLength** to 10 and call **isValid()** again.
4. In demo 4, click **Submit** with an empty form: the child focuses the first invalid field by itself.

The chapter ends with the comparison and "when to use what" tables, common mistakes and interview one-liners.

## System Design lab

Open http://localhost:5173/system-design. The first chapter, **Client–server communication patterns**, has a tab for each pattern from the [careerwithvasanth lesson](https://www.careerwithvasanth.com/learn/system-design/client-server-interaction-patterns), all running against **the same live server data**: a fake `ACME` stock price that changes every 3–8s, or when you click **🚀 Change the price now**. Every tab draws a **timeline** of requests and messages (◆ = server change, red bar = how long the page took to find out) and counts requests, wasted responses, missed versions and average delay.

| Tab | Backend | Try this |
|-----|---------|----------|
| 1 · Request–response | `GET /api/communication-patterns/ticker?delay=ms` | Fetch, then change the price: the page stays stale until you fetch again |
| 2 · Polling | same endpoint, called on a timer | Compare 0.5s vs 10s: wasted requests vs delay. Click 🚀 three times fast to miss versions. Pause when the tab is hidden |
| 3 · Long polling | `GET /long-poll?since=<version>&timeout=ms`: held until a change, `204` on timeout | Watch the pending request end the moment you click 🚀. Stop the backend to see exponential backoff |
| 4 · SSE | `GET /events` (`text/event-stream`, `id:`, `retry:`, named `notification` events, heartbeat) | **Drop & publish 2 while down**: the browser reconnects by itself with `Last-Event-ID` and the server replays what you missed |
| 5 · WebSockets | `ws` on the same port, `Origin` checked in the upgrade | Open two tabs and chat. Ping for round-trip time. **Server restart** with auto-reconnect on vs off |
| 🏁 Race | all of the above | All five clients side by side against the same changes |

The Vite proxy forwards WebSocket upgrades too (`ws: true` in `vite.config.js`), so every pattern is same-origin. Use DevTools → Network: the **EventStream** tab on the `events` request, and the **WS → Messages** tab on the `ws` request.

## Adding a new lab (e.g. performance)

1. Backend: create `backend/src/modules/<lab>/routes.js` exporting an Express `Router`, then add it to [`backend/src/modules/index.js`](backend/src/modules/index.js). Add an optional `start(server)` if the lab needs extra servers (see `micro-frontends`) or wants to attach to the main HTTP server (see `communication-patterns`, which handles WebSocket upgrades).
2. Frontend: create `frontend/src/labs/<lab>/<Lab>.jsx`, then add it to [`frontend/src/labs/registry.js`](frontend/src/labs/registry.js). It gets a route and a home-page card automatically.
