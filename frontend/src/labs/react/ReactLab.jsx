import { Link, Navigate, NavLink, Route, Routes } from 'react-router';
import { LazyLoadingLab } from './lazy-loading/LazyLoadingLab.jsx';

const BASE = '/react';

const SECTIONS = [
  {
    path: 'lazy-loading',
    title: '⚡ Lazy loading & code splitting',
    description: 'React.lazy(), Suspense and import(): split an app into chunks, load each one only when needed, and watch every chunk arrive in the Network tab.',
    Component: LazyLoadingLab,
  },
];

function ReactOverview() {
  return (
    <div className="grid">
      {SECTIONS.map((s) => (
        <Link key={s.path} to={`${BASE}/${s.path}`} className="card card-link">
          <h2>{s.title}</h2>
          <p className="muted">{s.description}</p>
        </Link>
      ))}
    </div>
  );
}

export function ReactLab() {
  return (
    <main className="container stack">
      <div>
        <h1>⚛️ React</h1>
        <p className="muted">
          React features that change how your app loads and renders. Each chapter has a hands-on example that you can watch
          in DevTools.
        </p>
      </div>

      <nav className="tabs">
        <NavLink to={BASE} end>Overview</NavLink>
        {SECTIONS.map((s) => <NavLink key={s.path} to={`${BASE}/${s.path}`}>{s.title}</NavLink>)}
      </nav>

      <Routes>
        <Route index element={<ReactOverview />} />
        {/* "/*" because a chapter can have its own nested routes (the lazy-loading mini app does). */}
        {SECTIONS.map(({ path, Component }) => <Route key={path} path={`${path}/*`} element={<Component />} />)}
        <Route path="*" element={<Navigate to={BASE} replace />} />
      </Routes>
    </main>
  );
}
