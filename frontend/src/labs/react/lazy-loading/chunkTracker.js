import { lazy, useSyncExternalStore } from 'react';

// A tiny store for the "chunk log" panel. It lives at module level (not in React state) on purpose: loaded modules
// stay loaded while you navigate around the SPA, so the log has to survive navigation too. A page reload resets both.
let state = { entries: [], delayMs: 1000, simulateFailure: false };
const listeners = new Set();
// name -> pending promise | 'loaded'. Only used to label log lines, the real caching is done by the module system.
const status = new Map();
let nextId = 1;

function update(patch) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

function log(icon, text) {
  const at = `+${(performance.now() / 1000).toFixed(2)}s`;
  update({ entries: [{ id: nextId++, at, icon, text }, ...state.entries].slice(0, 80) });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Wraps a dynamic import so every call shows up in the chunk log:
 *   lazy(() => track('Reports', () => import('./pages/Reports.jsx')))
 * import() still runs right away, so the request appears in the Network tab the moment you trigger it.
 * The simulated delay only holds the promise back, so the Suspense fallback stays visible on a fast localhost.
 */
export function track(name, importer, { reason = 'render', canFail = false } = {}) {
  const current = status.get(name);
  if (current === 'loaded') {
    log('♻️', `${name}: import() called again (${reason}). Already loaded, resolved from the module cache. No request.`);
    return importer();
  }
  if (current) {
    log('🔁', `${name}: import() called again (${reason}) while still downloading. Reusing the same request.`);
    return current;
  }

  const { delayMs } = state;
  const fail = canFail && state.simulateFailure;
  log('⬇️', `${name}: import() called (${reason}). Requesting the chunk...`);
  const start = performance.now();
  const promise = (fail
    ? sleep(delayMs).then(() => Promise.reject(new Error('Failed to fetch dynamically imported module (simulated)')))
    : Promise.all([importer(), sleep(delayMs)]).then(([mod]) => mod)
  ).then(
    (mod) => {
      status.set(name, 'loaded');
      const extra = delayMs ? `, including ${delayMs}ms of simulated delay` : '';
      log('✅', `${name}: loaded in ${Math.round(performance.now() - start)}ms${extra}.`);
      return mod;
    },
    (err) => {
      status.delete(name); // forget the failure, so the next attempt makes a fresh request
      log('❌', `${name}: ${err.message}.`);
      throw err;
    },
  );
  status.set(name, promise);
  return promise;
}

// React.lazy + track in one call. Call it once per component at module level (or in a state initializer), never
// directly in render: a new lazy() on every render would be a brand new component that suspends every time.
export function lazyTracked(name, importer, options) {
  return lazy(() => track(name, importer, options));
}

export const chunkLog = {
  clear: () => update({ entries: [] }),
  note: log,
  setDelay: (delayMs) => update({ delayMs }),
  setSimulateFailure: (simulateFailure) => update({ simulateFailure }),
};

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useChunkLog() {
  return useSyncExternalStore(subscribe, () => state);
}
