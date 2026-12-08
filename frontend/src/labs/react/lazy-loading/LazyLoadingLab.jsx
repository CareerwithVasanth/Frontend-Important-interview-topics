import { Component, Suspense, useState } from 'react';
import { Navigate, NavLink, Route, Routes, useLocation } from 'react-router';
import { ChunkLog } from './ChunkLog.jsx';
import { chunkLog, lazyTracked, track, useChunkLog } from './chunkTracker.js';
import { QuickStats } from './widgets/QuickStats.jsx';

const BASE = '/react/lazy-loading';
// The global <pre> style wraps with break-all, which splits code mid-word. Scroll instead.
const CODE_STYLE = { whiteSpace: 'pre', wordBreak: 'normal', overflowX: 'auto' };

// Every import() below has a literal path, so Vite can find it at build time and emit a separate chunk for it.
// The lazy components are created ONCE, here at module level, never inside a component.
const PAGES = [
  { path: '', label: 'Home', importer: () => import('./pages/Home.jsx') },
  { path: 'dashboard', label: 'Dashboard', importer: () => import('./pages/Dashboard.jsx') },
  { path: 'reports', label: 'Reports', importer: () => import('./pages/Reports.jsx') },
  // Settings.jsx only has a named export, so map it to the { default } shape that React.lazy() expects.
  { path: 'settings', label: 'Settings', importer: () => import('./pages/Settings.jsx').then((m) => ({ default: m.SettingsPage })) },
].map((page) => ({ ...page, name: `${page.label} page`, to: page.path ? `${BASE}/${page.path}` : BASE }));
const PAGE_COMPONENTS = Object.fromEntries(PAGES.map((p) => [p.path, lazyTracked(p.name, p.importer)]));

const BigDataTable = lazyTracked('BigDataTable', () => import('./widgets/BigDataTable.jsx'));

const loadFlakyWidget = () => import('./widgets/FlakyWidget.jsx');
const makeFlakyWidget = () => lazyTracked('FlakyWidget', loadFlakyWidget, { canFail: true });

// Code splitting without UI logic. These are plain functions outside any component: no lazy(), no Suspense, no
// state, nothing rendered differently. The split point is just import() with a literal path.
const NEEDS_CLONE_POLYFILL = !('structuredClone' in globalThis);
if (NEEDS_CLONE_POLYFILL) {
  track('structuredClone polyfill', () => import('./logic/structuredClonePolyfill.js'), { reason: 'feature detection' }).catch(() => {});
}

async function analyzeResponseTimes() {
  try {
    const { fakeResponseTimes, summarize } = await track('statistics.js', () => import('./logic/statistics.js'), { reason: 'plain function call' });
    const s = summarize(fakeResponseTimes(10_000));
    const ms = (v) => `${Math.round(v)}ms`;
    chunkLog.note('📊', `summarize(): ${s.count.toLocaleString()} samples · p50 ${ms(s.p50)} · p95 ${ms(s.p95)} · p99 ${ms(s.p99)} · max ${ms(s.max)}. Full result in the console.`);
    console.table(s);
  } catch {
    // track() already wrote the error to the chunk log.
  }
}

const CODE_BASICS = `import { lazy, Suspense } from 'react';

// 1. At module level, once. import() returns a Promise for the module, and the
//    bundler turns './pages/Reports.jsx' (and everything only it imports) into a separate chunk.
const Reports = lazy(() => import('./pages/Reports.jsx')); // the file must have a default export

// Named export? Map it to { default }:
const Settings = lazy(() => import('./pages/Settings.jsx').then((m) => ({ default: m.SettingsPage })));

function App() {
  return (
    // 2. Something above a lazy component says what to show while its chunk downloads.
    <Suspense fallback={<p>Loading...</p>}>
      <Reports /> {/* 3. The FIRST render calls import() and suspends. Later renders reuse the result. */}
    </Suspense>
  );
}`;

const CODE_TRACK = `// This chapter wraps every import() to write the chunk log on the right:
const Reports = lazy(() => track('Reports page', () => import('./pages/Reports.jsx')));

// Prefetch on hover: call the SAME import() early. The module system downloads it once,
// so by the time React asks for it on click, it is already there.
<NavLink to="reports" onMouseEnter={() => import('./pages/Reports.jsx')}>Reports</NavLink>`;

const CODE_NO_UI = `// logic/statistics.js: plain functions. No React, no JSX, nothing to render.
export function summarize(values) { /* count, mean, p50, p95, p99... */ }

// 1. On demand, from an ordinary function: an event handler, a timer, a WebSocket message...
async function analyzeResponseTimes() {
  const { summarize } = await import('./logic/statistics.js'); // <- the split point
  console.table(summarize(samples));
}

// 2. At startup, with no interaction at all: feature detection.
//    Modern browsers skip the import(), so they never download the polyfill chunk.
if (!('structuredClone' in globalThis)) {
  import('./logic/structuredClonePolyfill.js');
}

// 3. Off the main thread: Vite always emits a worker file as its own chunk.
const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });`;

const CODE_RETRY = `class ChunkErrorBoundary extends Component {
  state = { error: null };
  static getDerivedStateFromError(error) { return { error }; }
  render() {
    if (this.state.error) return <button onClick={this.props.onRetry}>Retry</button>;
    return this.props.children;
  }
}

// React.lazy() remembers a failed import forever, so Retry must create a NEW lazy component
// (and remount the boundary with a new key to clear its error).
const [Widget, setWidget] = useState(() => lazy(load));
const [attempt, setAttempt] = useState(0);
const retry = () => { setWidget(() => lazy(load)); setAttempt((a) => a + 1); };

<ChunkErrorBoundary key={attempt} onRetry={retry}>
  <Suspense fallback={<Spinner />}><Widget /></Suspense>
</ChunkErrorBoundary>`;

const RULES = [
  [<><code>import()</code> is a promise</>, <>Unlike a normal <code>import</code> at the top of a file, <code>import(&apos;./x.jsx&apos;)</code> runs when you call it and returns a Promise for the module. Bundlers treat every <code>import()</code> with a known path as a <b>split point</b>.</>],
  [<>Default export required</>, <><code>React.lazy()</code> waits for the promise and renders <code>module.default</code>. For a named export, map it: <code>.then((m) =&gt; (&#123; default: m.SettingsPage &#125;))</code>.</>],
  [<>Needs <code>&lt;Suspense&gt;</code></>, <>While the chunk downloads, the lazy component <b>suspends</b>. The nearest <code>&lt;Suspense fallback&gt;</code> above it shows the fallback instead.</>],
  [<>Downloaded once</>, <>The browser keeps every loaded module in its <b>module map</b> (one entry per URL), and <code>lazy()</code> remembers the resolved component. Navigating back or toggling a widget again makes <b>no new request</b>.</>],
  [<>Create it once</>, <>Call <code>lazy()</code> at module level. Calling it inside a component creates a brand new component on every render, which loses state and suspends again.</>],
];

const SPLITTING = [
  ['What is split', 'Whole pages', 'One heavy part of a page'],
  ['When it loads', 'On navigation (or earlier, with prefetch on hover)', 'On interaction: a click, opening a modal, scrolling into view'],
  ['In this chapter', 'Acme Admin: Home, Dashboard, Reports, Settings', 'BigDataTable, FlakyWidget'],
  ['Good for', 'Almost every app with more than a few routes. The easiest first win', 'Charts, rich text editors, maps, modals, admin-only tools'],
  ['Watch out for', 'A fallback flash on the first visit of each page (prefetch helps)', 'Splitting small components: many tiny requests cost more than they save'],
];

const GOTCHAS = [
  ['I never see the fallback.', 'Localhost is fast, so use the simulated delay. Also, React Router runs navigations inside startTransition, and during a transition React keeps the old page on screen instead of replacing it with a fallback. Untick "Show the fallback on navigation" in the mini app to see that.'],
  ['"Element type is invalid... got: undefined" or "lazy: Expected the result of a dynamic import() call".', 'The module has no default export. Export default, or map the named export to { default }.'],
  ['My component was not split into its own chunk.', 'If the same file is also imported normally (statically) anywhere, it is already in that bundle, so the bundler cannot move it out (Vite prints a warning). The path also has to be known at build time: import(`./pages/${name}.jsx`) works because the folder is known, import(someVariable) does not.'],
  ['"Failed to fetch dynamically imported module" right after a deploy.', 'The open tab still references old chunk names (old hashes) that the new deploy deleted. Keep old assets around for a while, or reload the page on the vite:preloadError event. An error boundary with Retry also helps with flaky networks.'],
  ['Should I lazy-load everything?', 'No. Never lazy-load what the user needs for the first paint (it delays LCP). Split by route first, then only heavy parts that many users never open.'],
  ['Does the chunk download again if I unmount the component?', 'No. Unmounting removes it from the screen, not from memory. Only a full page reload starts with an empty module map (and then the HTTP cache usually serves the file).'],
];

function pageForPath(pathname) {
  return PAGES.find((p) => p.to === pathname.replace(/\/$/, '')) ?? PAGES[0];
}

function Fallback({ children }) {
  return (
    <div className="fallback">
      <span className="spinner" /> {children}
    </div>
  );
}

function MiniApp() {
  const { pathname } = useLocation();
  const [prefetch, setPrefetch] = useState(false);
  const [freshBoundary, setFreshBoundary] = useState(true);
  const current = pageForPath(pathname);

  function prefetchPage(page) {
    track(page.name, page.importer, { reason: 'hover prefetch' }).catch(() => {});
  }

  return (
    <section className="card stack" style={{ gap: '0.5rem' }}>
      <h2>1 · Route-based splitting: a mini app</h2>
      <p>
        <b>Acme Admin</b> has four pages, and each route element is a <code>React.lazy()</code> component. Every page is its
        own chunk, downloaded the first time you open it.
      </p>
      <div className="row">
        <label>
          <input type="checkbox" checked={prefetch} onChange={(e) => setPrefetch(e.target.checked)} />
          Prefetch on hover
        </label>
        <label>
          <input type="checkbox" checked={freshBoundary} onChange={(e) => setFreshBoundary(e.target.checked)} />
          Show the fallback on navigation
        </label>
      </div>

      <div className="mini-app">
        <nav className="tabs">
          {PAGES.map((page) => (
            <NavLink
              key={page.path}
              to={page.to}
              end={page.path === ''}
              onMouseEnter={prefetch ? () => prefetchPage(page) : undefined}
            >
              {page.label}
            </NavLink>
          ))}
        </nav>
        <div className="mini-app-body">
          {/* A new key per route gives each page a fresh boundary, so the fallback shows even inside a transition. */}
          <Suspense key={freshBoundary ? pathname : 'shared'} fallback={<Fallback>Loading the <b>{current.label}</b> chunk...</Fallback>}>
            <Routes>
              {PAGES.map(({ path }) => {
                const Page = PAGE_COMPONENTS[path];
                return path ? <Route key={path} path={path} element={<Page />} /> : <Route key="index" index element={<Page />} />;
              })}
              <Route path="*" element={<Navigate to={BASE} replace />} />
            </Routes>
          </Suspense>
        </div>
      </div>

      <div className="lesson">
        <b>Try this</b>
        <ol className="steps">
          <li>Click <b>Dashboard</b>. The fallback shows, the log says ⬇️ then ✅, and the Network tab gets the Dashboard file (plus <code>salesData.js</code>, which it imports).</li>
          <li>Click <b>Reports</b>. Only the Reports file is requested: <code>salesData.js</code> is already loaded.</li>
          <li>Click <b>Home</b>, then <b>Dashboard</b> again. Instant, no fallback, no new log line, no new request.</li>
          <li>Reload, untick <b>Show the fallback on navigation</b>, and click a page you haven&apos;t opened. The old page stays on screen until the chunk arrives: that is <code>startTransition</code> at work.</li>
          <li>Reload, tick <b>Prefetch on hover</b> and untick <b>Show the fallback on navigation</b>. Hover <b>Settings</b> (the request starts now, the log says &quot;hover prefetch&quot;), wait a second, then click. The page swaps in instantly, the log shows ♻️ and Network shows no new request.</li>
        </ol>
        <p className="small" style={{ margin: 0 }}>
          Why untick the fallback for prefetch? <code>import()</code> always returns a promise, even for a cached module, so a
          brand new Suspense boundary still shows its fallback, and React keeps a fallback up for about 300ms to avoid flicker.
          Inside a transition React waits for that promise instead, so a prefetched page appears with no spinner at all.
        </p>
      </div>
      <pre style={CODE_STYLE}>{CODE_TRACK}</pre>
    </section>
  );
}

function ComponentSplitting() {
  const [showEager, setShowEager] = useState(false);
  const [showLazy, setShowLazy] = useState(false);

  return (
    <section className="card stack" style={{ gap: '0.5rem' }}>
      <h2>2 · Component-based splitting: a heavy widget on demand</h2>
      <p>
        Same idea, smaller scale: split out one <b>heavy</b> component that most visitors never open. Here a data table
        with 2,500 rows of data built into its module stands in for a chart library or a rich text editor.
      </p>
      <div className="two-col">
        <div className="stack" style={{ gap: '0.5rem' }}>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <h3>Eager: <code>QuickStats</code></h3>
            <button className="secondary" onClick={() => setShowEager((s) => !s)}>{showEager ? 'Hide' : 'Show'}</button>
          </div>
          <p className="muted small">
            <code>import &#123; QuickStats &#125; from &apos;./widgets/QuickStats.jsx&apos;</code>. Already inside the main bundle,
            so showing it makes no request and needs no fallback. Every visitor paid for it at startup, even if they never click.
          </p>
          {showEager && <QuickStats />}
        </div>
        <div className="stack" style={{ gap: '0.5rem' }}>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <h3>Lazy: <code>BigDataTable</code></h3>
            <button onClick={() => setShowLazy((s) => !s)}>{showLazy ? 'Hide' : 'Show'}</button>
          </div>
          <p className="muted small">
            <code>lazy(() =&gt; import(&apos;./widgets/BigDataTable.jsx&apos;))</code>. Nobody downloads its ~150 KB until the
            first click. Hide and show it again: no second request.
          </p>
        </div>
      </div>
      {showLazy && (
        <Suspense fallback={<Fallback>Loading the <b>BigDataTable</b> chunk...</Fallback>}>
          <BigDataTable />
        </Suspense>
      )}
    </section>
  );
}

class ChunkErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div className="warn row" style={{ justifyContent: 'space-between' }}>
          <span>❌ {this.state.error.message}</span>
          <button onClick={this.props.onRetry}>Retry</button>
        </div>
      );
    }
    return this.props.children;
  }
}

function PlainJsSplitting() {
  return (
    <section className="card stack" style={{ gap: '0.5rem' }}>
      <h2>3 · Splitting plain JavaScript (no UI logic)</h2>
      <p>
        Code splitting is a <b>bundler</b> feature, not a React feature. The bundler sees <code>import(&apos;./x.js&apos;)</code>{' '}
        with a literal path at build time and emits a separate chunk for it. That happens whether or not any component,
        route or condition is involved. <code>React.lazy()</code> is just one thing that <i>calls</i> <code>import()</code>.
      </p>
      <p>
        <code>logic/statistics.js</code> has no React and no JSX, and it renders nothing. The button below calls an ordinary
        function, defined outside any component, that imports the module and prints the result to the chunk log and the
        console. There is no <code>lazy()</code>, no <code>&lt;Suspense&gt;</code>, no state, and this card renders exactly
        the same before and after.
      </p>
      <div className="row">
        <button onClick={analyzeResponseTimes}>Run analyzeResponseTimes()</button>
        <span className="muted small">The first click downloads the chunk. Later clicks reuse it (♻️).</span>
      </div>
      <p className="muted small">
        The second example runs once at page load, with no click at all: feature detection for <code>structuredClone</code>.{' '}
        {NEEDS_CLONE_POLYFILL
          ? <>This browser lacks it, so the polyfill chunk was requested (see the log).</>
          : <>This browser already has it, so <code>structuredClonePolyfill-[hash].js</code> is in <code>dist/assets</code> but was <b>never requested</b>.</>}
      </p>
      <pre style={CODE_STYLE}>{CODE_NO_UI}</pre>
    </section>
  );
}

function ErrorHandling() {
  const { simulateFailure } = useChunkLog();
  const [show, setShow] = useState(false);
  const [FlakyWidget, setFlakyWidget] = useState(makeFlakyWidget);
  const [attempt, setAttempt] = useState(0);

  function retry() {
    setFlakyWidget(() => makeFlakyWidget());
    setAttempt((a) => a + 1);
  }

  return (
    <section className="card stack" style={{ gap: '0.5rem' }}>
      <h2>4 · When a chunk fails to load</h2>
      <p>
        A lazy chunk is a network request, so it can fail: a flaky connection, or a deploy that deleted the old chunk
        files. The rejected <code>import()</code> is thrown during render, so an <b>error boundary</b> catches it.
      </p>
      <div className="row">
        <label>
          <input type="checkbox" checked={simulateFailure} onChange={(e) => chunkLog.setSimulateFailure(e.target.checked)} />
          Simulate a failed download
        </label>
        <button className="secondary" onClick={() => setShow((s) => !s)}>{show ? 'Hide' : 'Show'} FlakyWidget</button>
      </div>
      <p className="muted small">
        The failure is simulated by the wrapper, so no request leaves the browser in that case. Tick it, click <b>Show</b>,
        then untick it and click <b>Retry</b>.
      </p>
      {show && (
        <ChunkErrorBoundary key={attempt} onRetry={retry}>
          <Suspense fallback={<Fallback>Loading the <b>FlakyWidget</b> chunk...</Fallback>}>
            <FlakyWidget />
          </Suspense>
        </ChunkErrorBoundary>
      )}
      <pre style={CODE_STYLE}>{CODE_RETRY}</pre>
    </section>
  );
}

export function LazyLoadingLab() {
  return (
    <div className="stack">
      <section className="card">
        <h2>Why split code at all?</h2>
        <p>
          Without splitting, the bundler puts your whole app into <b>one big JavaScript file</b>. A visitor who only wants
          the home page still downloads, parses and runs the code for every page and every widget. <b>Code splitting</b>{' '}
          cuts the app into several files (<b>chunks</b>), and <b>lazy loading</b> downloads each chunk only when it is
          needed. In React that is <code>React.lazy()</code> + <code>&lt;Suspense&gt;</code> + <code>import()</code>.
        </p>
        <pre style={CODE_STYLE}>{CODE_BASICS}</pre>
        <table style={{ marginTop: '0.5rem' }}>
          <tbody>
            {RULES.map(([rule, text], i) => (
              <tr key={i}><td style={{ width: '22%' }}><b>{rule}</b></td><td>{text}</td></tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="lesson" style={{ marginBottom: 0 }}>
        <b>How to watch it happen</b>
        <ol className="steps">
          <li>Open DevTools → <b>Network</b> and click the <b>JS</b> filter.</li>
          <li><b>Reload this page</b> so nothing from this chapter is loaded yet, then clear the Network list (🚫) so only new requests show up.</li>
          <li>Use the demos below. Each ⬇️ line in the chunk log should match one new request in Network, at the same moment. The <b>Initiator</b> column shows which code asked for it.</li>
        </ol>
        {import.meta.env.DEV ? (
          <p className="small" style={{ margin: 0 }}>
            <span className="badge neutral">vite dev</span> You are on the dev server, which does <b>not</b> bundle: every source
            file is served as its own ES module, so you will see <code>Dashboard.jsx</code> and <code>salesData.js</code> as
            separate requests. To see real production chunks, see <b>In a production build</b> below.
          </p>
        ) : (
          <p className="small" style={{ margin: 0 }}>
            <span className="badge ok">production build</span> You are looking at real chunks: expect files like{' '}
            <code>assets/Dashboard-[hash].js</code>.
          </p>
        )}
      </section>

      <div className="two-col">
        <div className="stack">
          <MiniApp />
          <ComponentSplitting />
          <PlainJsSplitting />
          <ErrorHandling />
        </div>
        <div className="sticky">
          <ChunkLog />
        </div>
      </div>

      <section className="card">
        <h2>Route-based vs component-based splitting</h2>
        <table>
          <thead><tr><th /><th>Route-based</th><th>Component-based</th></tr></thead>
          <tbody>
            {SPLITTING.map(([aspect, route, comp]) => (
              <tr key={aspect}><td><b>{aspect}</b></td><td>{route}</td><td>{comp}</td></tr>
            ))}
          </tbody>
        </table>
        <p className="muted small" style={{ marginTop: '0.5rem' }}>
          Both use the exact same tools. The only difference is <i>where</i> you put the <code>lazy()</code> boundary.
        </p>
      </section>

      <section className="card">
        <h2>In a production build</h2>
        <p>
          In <code>vite dev</code> nothing is bundled, so the Network tab shows one request per source file. The real
          chunks only exist after a build (Vite uses Rollup-style bundling):
        </p>
        <pre style={CODE_STYLE}>{`npm run build -w frontend      # writes frontend/dist/
ls frontend/dist/assets         # one hashed .js file per lazy module
npm run preview -w frontend     # serves dist/ on http://localhost:4173`}</pre>
        <ul>
          <li>Each <code>import()</code> becomes its own file: <code>Home-[hash].js</code>, <code>Dashboard-[hash].js</code>, <code>Reports-[hash].js</code>, <code>Settings-[hash].js</code>, <code>BigDataTable-[hash].js</code> (the biggest, it carries the dataset) and <code>FlakyWidget-[hash].js</code>.</li>
          <li>Plain JavaScript gets split the same way: <code>statistics-[hash].js</code> and <code>structuredClonePolyfill-[hash].js</code> contain no components at all.</li>
          <li><code>salesData.js</code> is used by two lazy pages, so it goes into a small <b>shared chunk</b> that is downloaded once, with whichever page comes first.</li>
          <li>Everything imported normally, like <code>QuickStats</code>, stays in the main <code>index-[hash].js</code>.</li>
          <li>The <code>[hash]</code> changes only when that file&apos;s content changes, so a server can cache chunks forever and a deploy only re-downloads what changed.</li>
          <li>Vite also preloads a chunk&apos;s own dependencies in parallel, so a page and its shared chunk arrive together instead of one after the other.</li>
        </ul>
        <p className="muted small">
          Open http://localhost:4173/react/lazy-loading with the Network tab open and repeat the demos: now each ⬇️ line
          matches one hashed chunk.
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
    </div>
  );
}
