import { useCallback, useEffect, useRef, useState } from 'react';
import { API, WS_URL, formatPrice, seconds, sleep } from './api.js';

// One hook per pattern. Each takes the `wire` recorder from useWire() and reports everything it
// sends and receives to it, so the demos and the race can compare them like for like.

function describe(ticker, result) {
  const price = `v${ticker.version} ${formatPrice(ticker.price)}`;
  if (result.initial) return `${price} (first snapshot)`;
  if (!result.fresh) return `${price}: same version as before, nothing new`;
  return `${price}: NEW, changed ${seconds(result.delay)} ago on the server`;
}

function logMissed(wire, result) {
  if (result.missed) wire.log('🙈', `Skipped ${result.missed} version(s): the price changed ${result.missed + 1} times since you last asked, but you only get the latest one.`);
}

/* ------------------------------------------------------------------ */
/* 1. Request–response                                                 */
/* ------------------------------------------------------------------ */
export function useRequestResponse(wire) {
  const [pending, setPending] = useState(0);

  const fetchOnce = useCallback(async (delayMs = 0) => {
    const id = wire.openSpan();
    const url = `${API}/ticker${delayMs ? `?delay=${delayMs}` : ''}`;
    wire.log('📤', `GET ${url}`);
    setPending((n) => n + 1);
    try {
      const res = await fetch(url);
      const text = await res.text();
      const ticker = JSON.parse(text);
      const result = wire.receive(ticker, text.length);
      wire.closeSpan(id, result.fresh ? 'fresh' : 'stale');
      wire.log(result.fresh ? '📥' : '😐', `${res.status} → ${describe(ticker, result)}. Connection done.`);
      logMissed(wire, result);
    } catch (error) {
      wire.closeSpan(id, 'error');
      wire.log('❌', `${error.message} (is the backend running?)`);
    } finally {
      setPending((n) => n - 1);
    }
  }, [wire]);

  return { fetchOnce, pending };
}

/* ------------------------------------------------------------------ */
/* 2. Polling                                                          */
/* ------------------------------------------------------------------ */
export function usePolling(wire, { running, intervalMs, pauseWhenHidden = false }) {
  const [nextAt, setNextAt] = useState(null);

  useEffect(() => {
    if (!running) return;
    const controller = new AbortController();
    let timer;

    // setTimeout after each response (not setInterval), so a slow server never gets overlapping requests.
    const schedule = () => {
      setNextAt(Date.now() + intervalMs);
      timer = setTimeout(poll, intervalMs);
    };

    async function poll() {
      if (pauseWhenHidden && document.visibilityState === 'hidden') {
        wire.log('😴', 'Tab is hidden: skipping this poll to save requests');
        return schedule();
      }
      const id = wire.openSpan();
      wire.log('📤', `GET ${API}/ticker (every ${seconds(intervalMs)})`);
      try {
        const res = await fetch(`${API}/ticker`, { signal: controller.signal });
        const text = await res.text();
        const ticker = JSON.parse(text);
        const result = wire.receive(ticker, text.length);
        wire.closeSpan(id, result.fresh ? 'fresh' : 'stale');
        wire.log(result.fresh ? '📥' : '🗑️', `${res.status} → ${describe(ticker, result)}${result.fresh || result.initial ? '' : ' (wasted request)'}`);
        logMissed(wire, result);
      } catch (error) {
        if (controller.signal.aborted) return wire.closeSpan(id, 'aborted');
        wire.closeSpan(id, 'error');
        wire.log('❌', error.message);
      }
      if (!controller.signal.aborted) schedule();
    }

    wire.log('▶️', `Polling started: one request every ${seconds(intervalMs)}`);
    poll();
    return () => {
      controller.abort();
      clearTimeout(timer);
      setNextAt(null);
      wire.log('⏹️', 'Polling stopped');
    };
  }, [running, intervalMs, pauseWhenHidden, wire]);

  return { nextAt };
}

/* ------------------------------------------------------------------ */
/* 3. Long polling                                                     */
/* ------------------------------------------------------------------ */
export function useLongPolling(wire, { running, timeoutMs }) {
  useEffect(() => {
    if (!running) return;
    const controller = new AbortController();
    const { signal } = controller;

    (async () => {
      let failures = 0;
      wire.log('▶️', 'Long polling started');
      while (!signal.aborted) {
        const since = wire.versionRef.current;
        const url = `${API}/long-poll?timeout=${timeoutMs}${since === null ? '' : `&since=${since}`}`;
        const id = wire.openSpan();
        wire.log('📤', `GET ${url}: "answer when you have something newer than v${since ?? '?'}"`);
        try {
          const res = await fetch(url, { signal });
          if (res.status === 204) {
            wire.closeSpan(id, 'timeout');
            wire.receiveEmpty();
            wire.log('⏱️', `204 No Content after ${seconds(timeoutMs)}: nothing changed. Asking again right away.`);
            continue;
          }
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const text = await res.text();
          const body = JSON.parse(text);
          const result = wire.receive(body.ticker, text.length);
          wire.closeSpan(id, result.fresh ? 'fresh' : 'stale');
          wire.log('📥', `${res.status} after the server held it for ${seconds(body.waitedMs)} → ${describe(body.ticker, result)}`);
          logMissed(wire, result);
          failures = 0;
        } catch (error) {
          if (signal.aborted) {
            wire.closeSpan(id, 'aborted');
            break;
          }
          wire.closeSpan(id, 'error');
          failures += 1;
          // Without a backoff, a dead server would get hammered by an instant retry loop.
          const backoff = Math.min(1000 * 2 ** (failures - 1), 15_000);
          wire.log('❌', `${error.message}. Retrying in ${seconds(backoff)} (exponential backoff)`);
          await sleep(backoff, signal);
        }
      }
    })();

    return () => {
      controller.abort();
      wire.log('⏹️', 'Long polling stopped (pending request aborted, the server releases it)');
    };
  }, [running, timeoutMs, wire]);
}

/* ------------------------------------------------------------------ */
/* 4. Server-Sent Events                                               */
/* ------------------------------------------------------------------ */
export const READY_STATE_SSE = ['CONNECTING', 'OPEN', 'CLOSED'];

export function useEventSource(wire, { connected, onNotification }) {
  // Starts at CONNECTING; the effect only updates it from EventSource callbacks.
  const [readyState, setReadyState] = useState(0);
  const [frames, setFrames] = useState([]);
  const notifyRef = useRef(onNotification);
  useEffect(() => { notifyRef.current = onNotification; }, [onNotification]);

  useEffect(() => {
    if (!connected) return;
    const addFrame = (frame) => setFrames((prev) => [frame, ...prev].slice(0, 25));

    const es = new EventSource(`${API}/events`);
    let spanId = wire.openSpan();
    wire.log('🤝', `new EventSource("${API}/events"): one GET that the server never finishes`);

    es.onopen = () => {
      setReadyState(es.readyState);
      if (spanId === null) spanId = wire.openSpan();
      wire.log('🔌', 'onopen: stream is OPEN (readyState 1). Now we just wait, no more requests.');
    };

    es.onmessage = (event) => {
      const ticker = JSON.parse(event.data);
      addFrame({ at: Date.now(), id: event.lastEventId, event: 'message', data: event.data });
      const result = wire.receive(ticker, event.data.length);
      const icon = ticker.kind === 'replay' ? '⏪' : '📥';
      const prefix = ticker.kind === 'replay' ? 'Replayed (published while you were disconnected): ' : '';
      wire.log(icon, `onmessage id=${event.lastEventId} → ${prefix}${describe(ticker, result)}`);
    };

    // Named events never reach onmessage, they need their own listener.
    es.addEventListener('notification', (event) => {
      const data = JSON.parse(event.data);
      addFrame({ at: Date.now(), event: 'notification', data: event.data });
      wire.receiveOther(event.data.length);
      wire.log('🔔', `"notification" event: ${data.text}`);
      notifyRef.current?.(data);
    });

    es.onerror = () => {
      setReadyState(es.readyState);
      if (spanId !== null) {
        wire.closeSpan(spanId, 'dropped');
        spanId = null;
      }
      if (es.readyState === EventSource.CONNECTING) {
        wire.log('🔄', `onerror: connection lost. The BROWSER reconnects by itself (retry: 3s) and sends Last-Event-ID: ${wire.versionRef.current ?? '(none)'}`);
      } else {
        wire.log('❌', 'onerror: CLOSED permanently (non-200 response or wrong Content-Type). No more retries.');
      }
    };

    return () => {
      es.close();
      if (spanId !== null) wire.closeSpan(spanId, 'closed');
      setReadyState(0); // ready for the next connect
      wire.log('⏹️', 'eventSource.close(): stream closed by the client, no reconnect');
    };
  }, [connected, wire]);

  return { readyState: connected ? readyState : 2, frames };
}

/* ------------------------------------------------------------------ */
/* 5. WebSockets                                                       */
/* ------------------------------------------------------------------ */
export const READY_STATE_WS = ['CONNECTING', 'OPEN', 'CLOSING', 'CLOSED'];

export function useWebSocket(wire, { connected, autoReconnect = false, name = '' }) {
  const [readyState, setReadyState] = useState(3);
  const [chat, setChat] = useState([]);
  const [info, setInfo] = useState({ id: null, online: 0, rtt: null, lastClose: null, reconnectAt: null });
  const [attempt, setAttempt] = useState(0);
  const socketRef = useRef(null);
  const optionsRef = useRef({ autoReconnect, name });
  useEffect(() => { optionsRef.current = { autoReconnect, name }; }, [autoReconnect, name]);

  useEffect(() => {
    if (!connected) return;
    let disposed = false;
    let retryTimer;
    let failures = 0;
    let socket;
    let spanId;

    const sendRaw = (message) => socket.send(JSON.stringify(message));

    function connect() {
      socket = new WebSocket(WS_URL);
      socketRef.current = socket;
      spanId = wire.openSpan();
      setReadyState(socket.readyState);
      setInfo((i) => ({ ...i, reconnectAt: null }));
      wire.log('🤝', `new WebSocket("${WS_URL}"): HTTP GET with "Upgrade: websocket"`);

      socket.onopen = () => {
        failures = 0;
        setReadyState(socket.readyState);
        wire.log('🔌', '101 Switching Protocols: socket OPEN. Both sides can now send at any time.');
        const wanted = optionsRef.current.name.trim();
        if (wanted) sendRaw({ type: 'rename', name: wanted });
      };

      socket.onmessage = (event) => {
        const msg = JSON.parse(event.data);
        const bytes = event.data.length;
        switch (msg.type) {
          case 'welcome': {
            setInfo((i) => ({ ...i, id: msg.id, online: msg.online }));
            const result = wire.receive(msg.ticker, bytes);
            wire.log('👋', `welcome: you are #${msg.id} (${msg.name}), ${msg.online} online → ${describe(msg.ticker, result)}`);
            break;
          }
          case 'tick': {
            const result = wire.receive(msg.ticker, bytes);
            wire.log('📥', `server push "tick" → ${describe(msg.ticker, result)}`);
            break;
          }
          case 'chat':
            wire.receiveOther(bytes);
            setChat((prev) => [...prev, msg].slice(-50));
            wire.log('💬', `${msg.from}: ${msg.text}`);
            break;
          case 'presence':
            wire.receiveOther(bytes);
            setInfo((i) => ({ ...i, online: msg.online }));
            wire.log('👥', `${msg.text} (${msg.online} online)`);
            break;
          case 'pong': {
            wire.receiveOther(bytes);
            const rtt = Date.now() - msg.sentAt;
            setInfo((i) => ({ ...i, rtt }));
            wire.log('🏓', `pong: round trip ${rtt}ms on the already-open socket (no new HTTP request)`);
            break;
          }
          case 'renamed':
            wire.receiveOther(bytes);
            wire.log('🏷️', `Server now calls you "${msg.name}"`);
            break;
          default:
            wire.receiveOther(bytes);
            wire.log('⚠️', `${msg.type}: ${msg.message ?? event.data}`);
        }
      };

      socket.onerror = () => wire.log('❌', 'onerror (the browser hides the details, see onclose for the code)');

      socket.onclose = (event) => {
        setReadyState(socket.readyState);
        wire.closeSpan(spanId, 'dropped');
        setInfo((i) => ({ ...i, lastClose: { code: event.code, reason: event.reason, wasClean: event.wasClean } }));
        if (disposed) return;
        wire.log('🔌', `onclose: code ${event.code}${event.reason ? ` "${event.reason}"` : ''}. WebSocket does NOT reconnect by itself.`);
        if (!optionsRef.current.autoReconnect) return;
        failures += 1;
        // Exponential backoff + jitter, so thousands of clients don't reconnect in the same millisecond.
        const base = Math.min(1000 * 2 ** (failures - 1), 10_000);
        const delay = Math.round(base / 2 + Math.random() * (base / 2));
        setInfo((i) => ({ ...i, reconnectAt: Date.now() + delay }));
        wire.log('🔁', `Our own reconnect logic: attempt ${failures} in ${seconds(delay)}`);
        retryTimer = setTimeout(connect, delay);
      };
    }

    connect();
    return () => {
      disposed = true;
      clearTimeout(retryTimer);
      socket.close(1000, 'Client disconnected');
      socketRef.current = null;
      wire.closeSpan(spanId, 'closed');
      setReadyState(3);
      wire.log('⏹️', 'socket.close(1000): closed by the client');
    };
  }, [connected, attempt, wire]);

  const send = useCallback((message, label) => {
    const socket = socketRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      wire.log('⚠️', 'Socket is not open: connect first');
      return false;
    }
    socket.send(JSON.stringify(message));
    wire.markSend();
    wire.log('📤', label ?? `send ${JSON.stringify(message)}`);
    return true;
  }, [wire]);

  return {
    readyState,
    chat,
    info,
    send,
    sendChat: (text) => send({ type: 'chat', text }, `send chat "${text}" (client → server on the same socket)`),
    ping: () => send({ type: 'ping', sentAt: Date.now() }, 'send ping'),
    rename: (newName) => send({ type: 'rename', name: newName }, `send rename "${newName}"`),
    // Manual reconnect after the server closed us and auto-reconnect was off.
    reconnect: () => setAttempt((n) => n + 1),
  };
}
