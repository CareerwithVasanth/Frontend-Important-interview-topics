import { Link, Navigate, NavLink, Route, Routes } from 'react-router';
import { CommunicationPatternsLab } from './communication-patterns/CommunicationPatternsLab.jsx';

const BASE = '/system-design';

const SECTIONS = [
  {
    path: 'communication-patterns',
    title: '🌐 Client–server communication patterns',
    description: 'Request–response, polling, long polling, Server-Sent Events and WebSockets, all watching the same live server. Race them side by side and chat between tabs.',
    Component: CommunicationPatternsLab,
  },
];

function SystemDesignOverview() {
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

export function SystemDesignLab() {
  return (
    <main className="container stack">
      <div>
        <h1>🏗️ System Design</h1>
        <p className="muted">
          Frontend system design building blocks. Each chapter runs a real client against a real Node server, so you can see
          the trade-offs in DevTools instead of just reading about them.
        </p>
      </div>

      <nav className="tabs">
        <NavLink to={BASE} end>Overview</NavLink>
        {SECTIONS.map((s) => <NavLink key={s.path} to={`${BASE}/${s.path}`}>{s.title}</NavLink>)}
      </nav>

      <Routes>
        <Route index element={<SystemDesignOverview />} />
        {SECTIONS.map(({ path, Component }) => <Route key={path} path={`${path}/*`} element={<Component />} />)}
        <Route path="*" element={<Navigate to={BASE} replace />} />
      </Routes>
    </main>
  );
}
