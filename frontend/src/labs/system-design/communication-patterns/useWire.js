import { useMemo, useRef, useState } from 'react';

// Records what one client sees on the wire: requests/connections (spans), every message that
// arrived, and each new version of the server data with how late it arrived. Feeds the stats
// and the timeline, so every pattern is measured the same way.

const KEEP_MS = 90_000;

const EMPTY = {
  spans: [], // { id, start, end, status } one per HTTP request, or per SSE / WebSocket connection
  arrivals: [], // { t, kind: 'fresh' | 'stale' | 'empty' | 'other' }
  updates: [], // { version, publishedAt, receivedAt } new data, excluding the first snapshot
  sends: [], // { t } client → server messages on an open connection (WebSocket)
  ticker: null,
  receivedAt: null,
  stats: { requests: 0, messages: 0, fresh: 0, wasted: 0, missed: 0, bytes: 0, totalDelay: 0, lastDelay: null },
};

const recent = (items, key = 't') => {
  const cutoff = Date.now() - KEEP_MS;
  // Spans still open (end === null) are always kept: an SSE or WebSocket connection can last for minutes.
  return items.filter((item) => item.end === null || (item.end ?? item[key]) >= cutoff);
};

let nextSpanId = 1;
const noop = () => {};

export function useWire(onLog = noop) {
  const [wire, setWire] = useState(EMPTY);
  const versionRef = useRef(null);

  const api = useMemo(() => ({
    versionRef,
    log: onLog,

    openSpan() {
      const id = nextSpanId++;
      setWire((w) => ({
        ...w,
        spans: [...recent(w.spans, 'start'), { id, start: Date.now(), end: null, status: 'pending' }],
        stats: { ...w.stats, requests: w.stats.requests + 1 },
      }));
      return id;
    },

    closeSpan(id, status) {
      const end = Date.now();
      setWire((w) => ({ ...w, spans: w.spans.map((s) => (s.id === id && s.end === null ? { ...s, end, status } : s)) }));
    },

    // A message carrying the server data. Returns whether it was new and how late it arrived.
    receive(ticker, bytes = 0) {
      const now = Date.now();
      const prev = versionRef.current;
      const initial = prev === null;
      const fresh = ticker.version !== prev;
      const missed = !initial && ticker.version > prev + 1 ? ticker.version - prev - 1 : 0;
      const delay = now - ticker.publishedAt;
      versionRef.current = ticker.version;

      setWire((w) => {
        const counted = fresh && !initial;
        return {
          ...w,
          ticker,
          receivedAt: now,
          arrivals: [...recent(w.arrivals), { t: now, kind: fresh ? 'fresh' : 'stale' }],
          updates: counted ? [...recent(w.updates, 'receivedAt'), { version: ticker.version, publishedAt: ticker.publishedAt, receivedAt: now }] : w.updates,
          stats: {
            ...w.stats,
            messages: w.stats.messages + 1,
            fresh: w.stats.fresh + (counted ? 1 : 0),
            wasted: w.stats.wasted + (fresh ? 0 : 1),
            missed: w.stats.missed + missed,
            bytes: w.stats.bytes + bytes,
            totalDelay: w.stats.totalDelay + (counted ? delay : 0),
            lastDelay: counted ? delay : w.stats.lastDelay,
          },
        };
      });
      return { fresh, initial, missed, delay };
    },

    // A response with no data at all (long-poll 204). It still cost a round trip.
    receiveEmpty() {
      setWire((w) => ({
        ...w,
        arrivals: [...recent(w.arrivals), { t: Date.now(), kind: 'empty' }],
        stats: { ...w.stats, messages: w.stats.messages + 1, wasted: w.stats.wasted + 1 },
      }));
    },

    // A message that is not about the ticker (chat, presence, pong...).
    receiveOther(bytes = 0) {
      setWire((w) => ({
        ...w,
        arrivals: [...recent(w.arrivals), { t: Date.now(), kind: 'other' }],
        stats: { ...w.stats, messages: w.stats.messages + 1, bytes: w.stats.bytes + bytes },
      }));
    },

    markSend() {
      setWire((w) => ({ ...w, sends: [...recent(w.sends), { t: Date.now() }] }));
    },

    reset() {
      versionRef.current = null;
      setWire(EMPTY);
    },
  }), [onLog]);

  return [wire, api];
}
