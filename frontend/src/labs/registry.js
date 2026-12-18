import { MicroFrontendsLab } from './micro-frontends/MicroFrontendsLab.jsx';
import { ReactLab } from './react/ReactLab.jsx';
import { ServiceWorkersLab } from './service-workers/ServiceWorkersLab.jsx';
import { StorageLab } from './storage/StorageLab.jsx';
import { SystemDesignLab } from './system-design/SystemDesignLab.jsx';
import { WebVitalsLab } from './web-vitals/WebVitalsLab.jsx';

// Register new labs here (performance, caching, CORS, ...). Each gets a route and a home-page card.
// A lab owns every URL under /<slug>/, so it can have its own sub-pages (see StorageLab).
export const labs = [
  {
    slug: 'storage',
    title: 'Storage',
    description: 'Cookies, IndexedDB and Cache Storage: what each is for, with hands-on demos (login sessions, an offline social feed, a cached photo gallery).',
    Component: StorageLab,
  },
  {
    slug: 'web-vitals',
    title: 'Web Vitals',
    description: 'Good vs bad LCP, CLS and INP. Side-by-side pages served by Node, measured live in Chrome DevTools.',
    Component: WebVitalsLab,
  },
  {
    slug: 'micro-frontends',
    title: 'Micro Frontends',
    description: 'One shop, three teams, four compositions: iframes, Web Components, import maps and Module Federation.',
    Component: MicroFrontendsLab,
  },
  {
    slug: 'service-workers',
    title: 'Service Workers',
    description: 'A proxy that lives in the browser: lifecycle, caching strategies, offline fallback and safe updates, with an offline-first news app.',
    Component: ServiceWorkersLab,
  },
  {
    slug: 'react',
    title: 'React',
    description: 'Lazy loading and code splitting with React.lazy, Suspense and import(), plus forwardRef & useImperativeHandle: what a parent can do with a ref to a child.',
    Component: ReactLab,
  },
  {
    slug: 'system-design',
    title: 'System Design',
    description: 'Client–server communication patterns: request–response, polling, long polling, SSE and WebSockets, live against the same server and raced side by side.',
    Component: SystemDesignLab,
  },
];
