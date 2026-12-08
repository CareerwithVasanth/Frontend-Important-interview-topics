// A side-effect-only module: importing it patches a global, it exports nothing and renders nothing.
// LazyLoadingLab.jsx imports it only when feature detection says the browser lacks structuredClone, so every modern
// browser skips the import() and never downloads this chunk, even though it exists in dist/assets.
// Simplified on purpose: a JSON round trip, which loses Dates, Maps, undefined, etc. Use a real polyfill in production.
if (!('structuredClone' in globalThis)) {
  globalThis.structuredClone = (value) => JSON.parse(JSON.stringify(value));
}
