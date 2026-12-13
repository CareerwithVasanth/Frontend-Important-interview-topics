// Trimmed excerpts of the real demo files ("// …" marks removed lines), grouped by approach, plus a React
// version of each pattern (reactSamples). Demo paths are relative to backend/src/modules/micro-frontends/
// unless they start with module-federation/.

const IFRAME_SHELL = `<!-- The shell: one <iframe> per team, each from the team's own origin -->
<iframe id="products-frame" title="Products"></iframe>
<iframe id="cart-frame" title="Cart"></iframe>

<script type="module">
  const frames = {
    products: { el: document.getElementById('products-frame'), origin: 'http://localhost:4001', ready: false },
    cart: { el: document.getElementById('cart-frame'), origin: 'http://localhost:4002', ready: false },
  };

  const send = (team, message) => {
    if (!frames[team].ready) return; // team is down: drop the message
    // Second argument = target origin. The browser refuses to deliver if the frame navigated elsewhere.
    frames[team].el.contentWindow.postMessage(message, frames[team].origin);
  };

  addEventListener('message', (event) => {
    // Identify the sender by its window AND origin. Never trust event.data alone.
    const team = Object.keys(frames).find((name) => frames[name].el.contentWindow === event.source);
    if (!team || event.origin !== frames[team].origin) return;
    const { type } = event.data ?? {};

    if (type === 'ready') frames[team].ready = true;
    else if (type === 'resize') frames[team].el.style.height = \`\${event.data.height}px\`;
    else if (type === 'add-to-cart') send('cart', { type: 'add', product: event.data.product }); // relay
    else if (type === 'cart-changed') document.getElementById('cart-count').textContent = event.data.count;
  });

  // Set src AFTER the listener exists. Initial "props" go in the URL.
  for (const [team, frame] of Object.entries(frames)) {
    frame.el.src = \`\${frame.origin}/iframe.html?currency=INR\`;
    // A 503 page still fires "load", so readiness comes from a handshake + timeout.
    setTimeout(() => { if (!frame.ready) showFallback(team); }, 3000);
  }

  currencySelect.addEventListener('change', (e) => {
    for (const team of Object.keys(frames)) send(team, { type: 'set-currency', currency: e.target.value });
  });
</script>`;

const IFRAME_PRODUCTS = `// Runs INSIDE the iframe, on http://localhost:4001
const SHELL_ORIGIN = 'http://localhost:4000';
const params = new URLSearchParams(location.search);

// Always pass a target origin: '*' would leak data to whoever embeds us.
const toShell = (message) => parent.postMessage(message, SHELL_ORIGIN);

const list = createProductList(document.getElementById('root'), {
  currency: params.get('currency') ?? 'INR',           // initial props from the URL
  onAdd: (product) => toShell({ type: 'add-to-cart', product }), // events up
});

addEventListener('message', (event) => {
  // Any window can postMessage us, so always check who sent it.
  if (event.origin !== SHELL_ORIGIN) return;
  if (event.data?.type === 'set-currency') list.setCurrency(event.data.currency); // prop updates
});

// The shell can't see our content height, so we report it ourselves.
new ResizeObserver(() =>
  toShell({ type: 'resize', height: Math.ceil(document.body.getBoundingClientRect().height) }),
).observe(document.body);

toShell({ type: 'ready' }); // handshake: "I loaded and I'm working"`;

const IFRAME_CART = `// Runs INSIDE the cart iframe, on http://localhost:4002
const store = createCartStore();
// …

store.subscribe(() => toShell({ type: 'cart-changed', count: store.count }));

addEventListener('message', (event) => {
  if (event.origin !== SHELL_ORIGIN) return;
  const { type } = event.data ?? {};
  if (type === 'add') store.add(event.data.product);   // relayed by the shell from Products
  if (type === 'set-currency') view.setCurrency(event.data.currency);
});`;

const WC_PRODUCTS = `// Team Products ships ONE script that registers a Custom Element.
class TeamProducts extends HTMLElement {
  static observedAttributes = ['currency']; // attributes we react to ("props down")
  #list;

  connectedCallback() {
    if (this.#list) return;
    // Shadow DOM: our styles can't leak out, and the shell's styles can't leak in.
    const shadow = this.attachShadow({ mode: 'open' });
    shadow.innerHTML = \`<style>\${styles}</style><div></div>\`;

    this.#list = createProductList(shadow.querySelector('div'), {
      currency: this.getAttribute('currency') ?? 'INR',
      // "Events up". composed: true lets the event cross the shadow boundary.
      onAdd: (product) =>
        this.dispatchEvent(new CustomEvent('add-to-cart', { detail: product, bubbles: true, composed: true })),
    });
  }

  attributeChangedCallback(name, _old, value) {
    if (name === 'currency') this.#list?.setCurrency(value);
  }
}

// The registry is global: two teams defining the same tag name would throw.
if (!customElements.get('team-products')) customElements.define('team-products', TeamProducts);`;

const WC_CART = `// Team Cart: attribute in, a public METHOD in, an event out.
class TeamCart extends HTMLElement {
  static observedAttributes = ['currency'];
  #store = createCartStore();
  // … connectedCallback() attaches a shadow root, like Products, then:
  //   this.#store.subscribe((store) => this.dispatchEvent(
  //     new CustomEvent('cart-change', { detail: { count: store.count }, bubbles: true, composed: true })));

  add(product) {          // the shell calls cart.add(product)
    this.#store.add(product);
  }
}

if (!customElements.get('team-cart')) customElements.define('team-cart', TeamCart);`;

const WC_SHELL = `<head>
  <style>
    /* Placeholder until the team's script defines the element */
    team-products:not(:defined)::before { content: 'Loading products…'; }
  </style>
  <!-- Load each team's element. onerror tells the shell which team is down. -->
  <script type="module" src="http://localhost:4001/element.js" onerror="__mfeFailed('products', this)"></script>
  <script type="module" src="http://localhost:4002/element.js" onerror="__mfeFailed('cart', this)"></script>
</head>
<body>
  <!-- The shell only writes tags. It doesn't care which framework built them. -->
  <team-products currency="INR"></team-products>
  <team-cart currency="INR"></team-cart>

  <script type="module">
    const products = document.querySelector('team-products');
    const cart = document.querySelector('team-cart');

    // Events up: composed events bubble out of the shadow roots to the document.
    document.addEventListener('add-to-cart', (event) => cart.add(event.detail));
    document.addEventListener('cart-change', (event) => {
      document.getElementById('cart-count').textContent = event.detail.count;
    });

    // Props down: setAttribute triggers attributeChangedCallback inside each element.
    currencySelect.addEventListener('change', () => {
      products.setAttribute('currency', currencySelect.value);
      cart.setAttribute('currency', currencySelect.value);
    });
  </script>
</body>`;

const IM_SHELL = `<head>
  <!-- Must come before any module script. Maps bare names to URLs for EVERY module on the page.
       Deploying a team = changing one URL here. -->
  <script type="importmap">
    {
      "imports": {
        "@shop/event-bus": "/micro-frontends/shared/event-bus.js",
        "@team/products": "http://localhost:4001/esm.js",
        "@team/cart": "http://localhost:4002/esm.js"
      }
    }
  </script>
</head>
<body>
  <div id="products-slot"></div>
  <div id="cart-slot"></div>

  <script type="module">
    import { on } from '@shop/event-bus';

    on('cart:changed', ({ count }) => { document.getElementById('cart-count').textContent = count; });

    async function mountRemote(specifier, el, props) {
      try {
        const remote = await import(specifier); // resolved through the import map
        el.replaceChildren();
        return remote.mount(el, props);         // the contract: mount(el, props)
      } catch (err) {
        el.innerHTML = \`<div class="shell-fallback">\${specifier} failed to load.</div>\`;
      }
    }

    const products = await mountRemote('@team/products', document.getElementById('products-slot'), { currency: 'INR' });
    const cart = await mountRemote('@team/cart', document.getElementById('cart-slot'), { currency: 'INR' });

    currencySelect.addEventListener('change', () => {
      products?.update({ currency: currencySelect.value });
      cart?.update({ currency: currencySelect.value });
    });
  </script>
</body>`;

const IM_BUS = `// Owned by the shell. Every micro frontend that imports '@shop/event-bus' resolves to this ONE URL,
// and ES modules are singletons per URL, per page, so they all share this instance.
const target = new EventTarget();

export const instanceId = Math.random().toString(36).slice(2, 7);

export function emit(type, detail) {
  target.dispatchEvent(new CustomEvent(type, { detail }));
}

export function on(type, handler) {
  const listener = (event) => handler(event.detail);
  target.addEventListener(type, listener);
  return () => target.removeEventListener(type, listener); // unsubscribe
}`;

const IM_TEAMS = `// teams/products/esm.js — served from http://localhost:4001
import { emit } from '@shop/event-bus'; // bare specifier: the SHELL's import map decides the URL

// Contract: mount(element, props) → { update(props), unmount() }
export function mount(el, { currency = 'INR' } = {}) {
  // No iframe, no Shadow DOM: this <style> is global and can restyle the whole page.
  const style = Object.assign(document.createElement('style'), { textContent: styles });
  document.head.append(style);

  const list = createProductList(el, { currency, onAdd: (product) => emit('cart:add', product) });

  return {
    update: (props) => props.currency && list.setCurrency(props.currency),
    unmount() { style.remove(); el.replaceChildren(); },
  };
}

// teams/cart/esm.js — served from http://localhost:4002
import { emit, on } from '@shop/event-bus';

export function mount(el, { currency = 'INR' } = {}) {
  // … same <style> + view setup
  // Pub/sub: Products publishes 'cart:add', Cart subscribes. Neither team imports the other.
  const off = on('cart:add', (product) => store.add(product));
  const unsubscribe = store.subscribe(() => emit('cart:changed', { count: store.count }));

  return {
    update: (props) => props.currency && view.setCurrency(props.currency),
    unmount() { off(); unsubscribe(); style.remove(); el.replaceChildren(); }, // clean up listeners!
  };
}`;

const MF_REMOTE_CONFIG = `// module-federation/products/vite.config.js — Team Products (the "remote")
import { federation } from '@module-federation/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import pkg from './package.json' with { type: 'json' };

export default defineConfig({
  // origin: absolute asset URLs, so chunks load from :5181 even inside the host page.
  server: { port: 5181, strictPort: true, origin: 'http://localhost:5181' },
  plugins: [
    federation({
      name: 'products',
      filename: 'remoteEntry.js',                         // the manifest the host fetches
      exposes: { './ProductList': './src/ProductList.jsx' }, // host imports 'products/ProductList'
      // Negotiated at runtime: if the host already provides a compatible React, use that one.
      shared: {
        react: { singleton: true, requiredVersion: pkg.dependencies.react },
        'react-dom': { singleton: true, requiredVersion: pkg.dependencies['react-dom'] },
      },
    }),
    react(),
  ],
});`;

const MF_HOST_CONFIG = `// module-federation/host/vite.config.js — the shell (the "host")
const remote = (name, port) => ({
  type: 'module',
  name,
  entry: \`http://localhost:\${port}/remoteEntry.js\`,
  entryGlobalName: name,
  shareScope: 'default',
});

export default defineConfig({
  server: { port: 5180, strictPort: true },
  plugins: [
    federation({
      name: 'shell',
      // Where each team lives at runtime. Only these URLs change when a team deploys.
      remotes: {
        products: remote('products', 5181),
        cart: remote('cart', 5182),
      },
      shared: {
        react: { singleton: true, requiredVersion: pkg.dependencies.react },
        'react-dom': { singleton: true, requiredVersion: pkg.dependencies['react-dom'] },
      },
    }),
    react(),
  ],
});`;

const MF_HOST_APP = `// module-federation/host/src/App.jsx
import { lazy, Suspense, useState } from 'react';
import { RemoteBoundary } from './RemoteBoundary.jsx';

// Not in node_modules: resolved at RUNTIME by fetching http://localhost:5181/remoteEntry.js
const ProductList = lazy(() => import('products/ProductList'));
const CartPanel = lazy(() => import('cart/CartPanel'));

export default function App() {
  const [currency, setCurrency] = useState('INR');
  const [lines, setLines] = useState([]); // the shell owns the cart state

  function addToCart(product) {
    setLines((prev) => {
      const existing = prev.find((line) => line.product.id === product.id);
      if (!existing) return [...prev, { product, qty: 1 }];
      return prev.map((line) => (line === existing ? { ...line, qty: line.qty + 1 } : line));
    });
  }

  // One React tree: remotes are plain components that get props and callbacks.
  return (
    <>
      <RemoteBoundary team="products">
        <Suspense fallback={<p>Loading products…</p>}>
          <ProductList currency={currency} onAdd={addToCart} />
        </Suspense>
      </RemoteBoundary>
      <RemoteBoundary team="cart">
        <Suspense fallback={<p>Loading cart…</p>}>
          <CartPanel lines={lines} currency={currency} onClear={() => setLines([])} />
        </Suspense>
      </RemoteBoundary>
    </>
  );
}

// module-federation/host/src/RemoteBoundary.jsx — one per slot, so one team's failure stays in its slot
import { Component } from 'react';

export class RemoteBoundary extends Component {
  state = { error: null };
  static getDerivedStateFromError(error) { return { error }; }
  render() {
    if (this.state.error) return <div>The {this.props.team} micro frontend failed to load.</div>;
    return this.props.children;
  }
}`;

const MF_REMOTE_COMPONENT = `// module-federation/products/src/ProductList.jsx — the exposed module
import { useState } from 'react'; // works only because host and remote share ONE React

export default function ProductList({ currency = 'INR', onAdd }) {
  const [justAdded, setJustAdded] = useState(null);

  return (
    <ul>
      {PRODUCTS.map((p) => (
        <li key={p.id}>
          {p.name} · {formatPrice(p.price, currency)}
          <button onClick={() => { onAdd?.(p); setJustAdded(p.id); }}>
            {justAdded === p.id ? 'Added ✓' : 'Add to cart'}
          </button>
        </li>
      ))}
    </ul>
  );
}`;

// ---------- React versions: the same patterns with a React shell and/or React teams ----------
// ProductList({ currency, onAdd }) and CartPanel({ lines, currency, onClear }) are the plain components from
// module-federation/*/src. Only the wrapper around them changes between approaches.

const REACT_IFRAME_SHELL = `// Shell (React 19): one reusable component per iframe slot
import { useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';

function RemoteFrame({ ref, title, origin, currency, onMessage }) {
  const frameRef = useRef(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [height, setHeight] = useState(150);
  // The URL only carries the INITIAL props. Changing src later would reload the team's whole app.
  const [src] = useState(() => \`\${origin}/iframe.html?currency=\${currency}\`);

  // Lets the parent call cartFrame.current.send(...). React 19: ref is a normal prop.
  useImperativeHandle(ref, () => ({
    send: (message) => ready && frameRef.current.contentWindow.postMessage(message, origin),
  }));

  useEffect(() => {
    function handleMessage(event) {
      // Identify the sender by its window AND origin
      if (event.source !== frameRef.current?.contentWindow || event.origin !== origin) return;
      const { type } = event.data ?? {};
      if (type === 'ready') setReady(true);
      else if (type === 'resize') setHeight(event.data.height);
      else onMessage(event.data);
    }
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [origin, onMessage]);

  // Handshake: a 503 page still fires "load", so only a 'ready' message proves the team works.
  useEffect(() => {
    if (ready) return;
    const timer = setTimeout(() => setFailed(true), 3000);
    return () => clearTimeout(timer);
  }, [ready]);

  // Later prop changes → postMessage
  useEffect(() => {
    if (ready) frameRef.current.contentWindow.postMessage({ type: 'set-currency', currency }, origin);
  }, [ready, currency, origin]);

  if (failed) return <div className="fallback">The {title} micro frontend isn't responding.</div>;
  return <iframe ref={frameRef} title={title} src={src} style={{ width: '100%', border: 0, height }} />;
}

export default function Shell() {
  const [currency, setCurrency] = useState('INR');
  const [count, setCount] = useState(0);
  const cartFrame = useRef(null);

  // useCallback: a stable onMessage, so RemoteFrame doesn't re-subscribe on every render
  const onProductsMessage = useCallback((data) => {
    if (data.type === 'add-to-cart') cartFrame.current?.send({ type: 'add', product: data.product }); // relay
  }, []);
  const onCartMessage = useCallback((data) => {
    if (data.type === 'cart-changed') setCount(data.count);
  }, []);

  return (
    <>
      <header>
        <select value={currency} onChange={(e) => setCurrency(e.target.value)}>
          <option>INR</option>
          <option>USD</option>
        </select>
        🛒 {count}
      </header>
      <RemoteFrame title="Products" origin="http://localhost:4001" currency={currency} onMessage={onProductsMessage} />
      <RemoteFrame ref={cartFrame} title="Cart" origin="http://localhost:4002" currency={currency} onMessage={onCartMessage} />
    </>
  );
}`;

const REACT_IFRAME_TEAM = `// Team Products (React): the app served at http://localhost:4001/iframe.html
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import ProductList from './ProductList.jsx';

const SHELL_ORIGIN = 'http://localhost:4000';
const toShell = (message) => window.parent.postMessage(message, SHELL_ORIGIN);

function IframeApp() {
  // Initial props from the URL, later ones from postMessage
  const [currency, setCurrency] = useState(
    () => new URLSearchParams(location.search).get('currency') ?? 'INR',
  );

  useEffect(() => {
    function handleMessage(event) {
      if (event.origin !== SHELL_ORIGIN) return; // any window can message us
      if (event.data?.type === 'set-currency') setCurrency(event.data.currency);
    }
    window.addEventListener('message', handleMessage);
    toShell({ type: 'ready' }); // handshake, sent once the listener exists
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  // The shell can't measure us, so report our height whenever it changes
  useEffect(() => {
    const observer = new ResizeObserver(() =>
      toShell({ type: 'resize', height: Math.ceil(document.body.getBoundingClientRect().height) }),
    );
    observer.observe(document.body);
    return () => observer.disconnect();
  }, []);

  return <ProductList currency={currency} onAdd={(product) => toShell({ type: 'add-to-cart', product })} />;
}

createRoot(document.getElementById('root')).render(<IframeApp />);`;

const REACT_WC_PRODUCTS = `// Team Products (React inside a Custom Element), built to http://localhost:4001/element.js
import { createRoot } from 'react-dom/client';
import ProductList from './ProductList.jsx';
import styles from './products.css?inline'; // CSS as a string, to inject into the shadow root

class TeamProducts extends HTMLElement {
  static observedAttributes = ['currency'];
  #root = null;

  connectedCallback() {
    if (!this.shadowRoot) {
      this.attachShadow({ mode: 'open' }).innerHTML = \`<style>\${styles}</style><div></div>\`;
    }
    // React renders INSIDE the shadow root, so the team's CSS stays scoped
    this.#root ??= createRoot(this.shadowRoot.querySelector('div'));
    this.#render();
  }

  attributeChangedCallback() {
    this.#render(); // attribute changed → re-render with new props
  }

  disconnectedCallback() {
    // Deferred, for two reasons: a React shell removing us is mid-commit and can't synchronously
    // unmount another root, and a move (disconnect + reconnect) should keep the same root.
    setTimeout(() => {
      if (this.isConnected) return;
      this.#root?.unmount();
      this.#root = null;
    });
  }

  #render() {
    this.#root?.render(
      <ProductList
        currency={this.getAttribute('currency') ?? 'INR'}
        onAdd={(product) =>
          this.dispatchEvent(new CustomEvent('add-to-cart', { detail: product, bubbles: true, composed: true }))
        }
      />,
    );
  }
}

if (!customElements.get('team-products')) customElements.define('team-products', TeamProducts);`;

const REACT_WC_CART = `// Team Cart (React inside a Custom Element), built to http://localhost:4002/element.js
import CartPanel from './CartPanel.jsx';

const addLine = (lines, product) =>
  lines.some((line) => line.product.id === product.id)
    ? lines.map((line) => (line.product.id === product.id ? { ...line, qty: line.qty + 1 } : line))
    : [...lines, { product, qty: 1 }];

class TeamCart extends HTMLElement {
  static observedAttributes = ['currency'];
  #root = null;
  #lines = []; // state lives on the element, so the public add() method can change it

  // connectedCallback / disconnectedCallback: same as TeamProducts

  attributeChangedCallback() {
    this.#render();
  }

  add(product) { // the shell calls cart.add(product)
    this.#setLines(addLine(this.#lines, product));
  }

  #setLines(lines) {
    this.#lines = lines;
    this.#render();
    const count = lines.reduce((n, line) => n + line.qty, 0);
    this.dispatchEvent(new CustomEvent('cart-change', { detail: { count }, bubbles: true, composed: true }));
  }

  #render() {
    this.#root?.render(
      <CartPanel
        lines={this.#lines}
        currency={this.getAttribute('currency') ?? 'INR'}
        onClear={() => this.#setLines([])}
      />,
    );
  }
}

if (!customElements.get('team-cart')) customElements.define('team-cart', TeamCart);`;

const REACT_WC_SHELL = `// Shell (React 19) using the teams' Custom Elements.
// index.html loads the teams' scripts first:
//   <script type="module" src="http://localhost:4001/element.js"></script>
//   <script type="module" src="http://localhost:4002/element.js"></script>
import { useEffect, useRef, useState } from 'react';

export default function Shell() {
  const [currency, setCurrency] = useState('INR');
  const [count, setCount] = useState(0);
  const productsRef = useRef(null);
  const cartRef = useRef(null);

  // Events up: subscribe to the custom DOM events with addEventListener
  useEffect(() => {
    const products = productsRef.current;
    const cart = cartRef.current;
    const onAdd = (event) => cart.add?.(event.detail); // add is undefined until the element is defined
    const onCartChange = (event) => setCount(event.detail.count);

    products.addEventListener('add-to-cart', onAdd);
    cart.addEventListener('cart-change', onCartChange);
    return () => {
      products.removeEventListener('add-to-cart', onAdd);
      cart.removeEventListener('cart-change', onCartChange);
    };
  }, []);

  return (
    <>
      <header>
        <select value={currency} onChange={(e) => setCurrency(e.target.value)}>
          <option>INR</option>
          <option>USD</option>
        </select>
        🛒 {count}
      </header>
      {/* Props down. The elements have no "currency" property, so React sets the attribute,
          which triggers attributeChangedCallback inside the element. */}
      <team-products ref={productsRef} currency={currency} />
      <team-cart ref={cartRef} currency={currency} />
    </>
  );
}`;

const REACT_IM_SHELL = `<!-- Shell index.html: the import map must come before the app's module script -->
<script type="importmap">
  {
    "imports": {
      "@shop/event-bus": "/shared/event-bus.js",
      "@team/products": "http://localhost:4001/esm.js",
      "@team/cart": "http://localhost:4002/esm.js"
    }
  }
</script>
<script type="module" src="/src/main.jsx"></script>

// Shell (React): src/App.jsx
import { useEffect, useRef, useState } from 'react';

// Mounts any remote that follows the mount(el, props) → { update, unmount } contract
function RemoteMount({ specifier, ...props }) {
  const elRef = useRef(null);
  const remoteRef = useRef(null);
  const propsRef = useRef(props);
  const [error, setError] = useState(null);

  // Every render: keep the latest props and push them into the remote (no remount)
  useEffect(() => {
    propsRef.current = props;
    remoteRef.current?.update(props);
  });

  useEffect(() => {
    let cancelled = false;
    // specifier is a variable, so Vite leaves the import alone and the browser's import map resolves it
    import(/* @vite-ignore */ specifier)
      .then((remote) => {
        if (!cancelled) remoteRef.current = remote.mount(elRef.current, propsRef.current);
      })
      .catch((err) => !cancelled && setError(err));

    return () => {
      cancelled = true; // unmounted before the import finished
      remoteRef.current?.unmount();
      remoteRef.current = null;
    };
  }, [specifier]);

  if (error) return <div className="fallback">{specifier} failed to load. The rest of the shop still works.</div>;
  return <div ref={elRef} />;
}

export default function Shell() {
  const [currency, setCurrency] = useState('INR');
  const [count, setCount] = useState(0);

  return (
    <>
      <header>
        <select value={currency} onChange={(e) => setCurrency(e.target.value)}>
          <option>INR</option>
          <option>USD</option>
        </select>
        🛒 {count}
      </header>
      <RemoteMount specifier="@team/products" currency={currency} />
      <RemoteMount specifier="@team/cart" currency={currency} onCountChange={setCount} />
    </>
  );
}`;

const REACT_IM_TEAMS = `// Team Products (React), built to http://localhost:4001/esm.js
// The build marks '@shop/event-bus' as external, so the import map resolves it at runtime.
import { createRoot } from 'react-dom/client';
import { emit } from '@shop/event-bus';
import ProductList from './ProductList.jsx';

// Same framework-agnostic contract as before. React is a hidden implementation detail.
export function mount(el, props) {
  const root = createRoot(el);
  let current = props;
  const render = () =>
    root.render(<ProductList currency={current.currency} onAdd={(product) => emit('cart:add', product)} />);
  render();

  return {
    update(next) { current = { ...current, ...next }; render(); },
    // Deferred: a React shell calls this from an effect cleanup, mid-commit, and React
    // can't synchronously unmount one root while it's rendering another.
    unmount() { setTimeout(() => root.unmount()); },
  };
}

// Team Cart (React), built to http://localhost:4002/esm.js
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { on } from '@shop/event-bus';
import CartPanel from './CartPanel.jsx';

// addLine(lines, product): the same helper as in the Web Components tab

function CartApp({ currency, onCountChange }) {
  const [lines, setLines] = useState([]);
  const count = lines.reduce((n, line) => n + line.qty, 0);

  // on() returns its unsubscribe function, which is exactly what the effect cleanup needs
  useEffect(() => on('cart:add', (product) => setLines((prev) => addLine(prev, product))), []);
  useEffect(() => onCountChange?.(count), [count, onCountChange]);

  return <CartPanel lines={lines} currency={currency} onClear={() => setLines([])} />;
}

export function mount(el, props) {
  const root = createRoot(el);
  let current = props;
  const render = () => root.render(<CartApp {...current} />);
  render();

  return {
    update(next) { current = { ...current, ...next }; render(); },
    unmount() { setTimeout(() => root.unmount()); }, // deferred, same reason as Products
  };
}`;

export const CODE_REFERENCE = [
  {
    key: 'iframe',
    title: 'Iframes',
    idea: 'The shell embeds each team page and relays postMessage between them. Everything crosses a window boundary, so every message is checked by origin.',
    samples: [
      { file: 'shell/iframes.html', label: 'Shell: embed, handshake, relay', code: IFRAME_SHELL },
      { file: 'teams/products/iframe.js', label: 'Team Products: talk to the parent', code: IFRAME_PRODUCTS },
      { file: 'teams/cart/iframe.js', label: 'Team Cart: receive relayed messages', code: IFRAME_CART },
    ],
    reactIdea: 'All the postMessage plumbing moves into useEffect hooks with cleanup. Props after the first render are sent as messages, never by changing src, which would reload the team\'s app.',
    reactSamples: [
      { file: 'Shell: App.jsx', label: 'React shell: <RemoteFrame> component', code: REACT_IFRAME_SHELL },
      { file: 'Team Products: main.jsx', label: 'React team: the app inside the iframe', code: REACT_IFRAME_TEAM },
    ],
  },
  {
    key: 'wc',
    title: 'Web Components',
    idea: 'Each team defines a Custom Element with Shadow DOM. Attributes and methods go in, composed DOM events come out.',
    samples: [
      { file: 'teams/products/element.js', label: 'Team Products: define the element', code: WC_PRODUCTS },
      { file: 'teams/cart/element.js', label: 'Team Cart: expose a method', code: WC_CART },
      { file: 'shell/web-components.html', label: 'Shell: load scripts, write tags, wire events', code: WC_SHELL },
    ],
    reactIdea: 'A team wraps its React component in a Custom Element: createRoot() inside the shadow root, render() again when an attribute changes, unmount() on disconnect. A React shell renders the tags like normal JSX and listens for custom events with addEventListener.',
    reactSamples: [
      { file: 'Team Products: element.jsx', label: 'React team: wrap a component as a Custom Element', code: REACT_WC_PRODUCTS },
      { file: 'Team Cart: element.jsx', label: 'React team: public method + state on the element', code: REACT_WC_CART },
      { file: 'Shell: App.jsx', label: 'React shell: use the elements in JSX', code: REACT_WC_SHELL },
    ],
  },
  {
    key: 'importMaps',
    title: 'Import maps',
    idea: 'The import map turns bare names into team URLs. Each team exports mount(el, props), and they talk through a shared event bus module.',
    samples: [
      { file: 'shell/import-maps.html', label: 'Shell: import map + dynamic import()', code: IM_SHELL },
      { file: 'shell/shared/event-bus.js', label: 'Shared: one bus instance for everyone', code: IM_BUS },
      { file: 'teams/*/esm.js', label: 'Teams: the mount() contract', code: IM_TEAMS },
    ],
    reactIdea: 'The mount(el, props) contract stays framework-agnostic: React teams implement it with createRoot(), and a React shell wraps it in a <RemoteMount> component. Each team bundles its own React here (it works, because every team has its own root, but React is downloaded twice). To share one copy, add react to the import map and mark it external in each team\'s build.',
    reactSamples: [
      { file: 'Shell: index.html + App.jsx', label: 'React shell: <RemoteMount> component', code: REACT_IM_SHELL },
      { file: 'Teams: esm.jsx', label: 'React teams: mount() with createRoot()', code: REACT_IM_TEAMS },
    ],
  },
  {
    key: 'mf',
    title: 'Module Federation',
    idea: 'Remotes expose modules through remoteEntry.js; the host lists remotes by URL and imports them like packages, sharing one React.',
    samples: [
      { file: 'module-federation/products/vite.config.js', label: 'Remote: expose + share', code: MF_REMOTE_CONFIG },
      { file: 'module-federation/products/src/ProductList.jsx', label: 'Remote: the exposed component', code: MF_REMOTE_COMPONENT },
      { file: 'module-federation/host/vite.config.js', label: 'Host: declare remotes', code: MF_HOST_CONFIG },
      { file: 'module-federation/host/src/App.jsx', label: 'Host: lazy import + error boundary', code: MF_HOST_APP },
    ],
  },
];
