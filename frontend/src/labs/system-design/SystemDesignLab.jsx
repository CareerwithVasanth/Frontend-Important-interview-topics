import { Link, Navigate, NavLink, Route, Routes } from 'react-router';
import { CommunicationPatternsLab } from './communication-patterns/CommunicationPatternsLab.jsx';
import { ThreatModelingLab } from './threat-modeling/ThreatModelingLab.jsx';

const BASE = '/system-design';

const SECTIONS = [
  {
    path: 'communication-patterns',
    title: '🌐 Client–server communication patterns',
    description: 'Request–response, polling, long polling, Server-Sent Events and WebSockets, all watching the same live server. Race them side by side and chat between tabs.',
    Component: CommunicationPatternsLab,
  },
  {
    path: 'threat-modeling',
    title: '🛡️ Frontend security threat modeling',
    description: 'Map browser trust boundaries, trace a stored-XSS threat, and compare the vulnerable rendering pattern with its safe fix.',
    Component: ThreatModelingLab,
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
          Frontend system design building blocks, from live client–server patterns to browser security threat modeling.
          Explore the trade-offs with working demos and guided walkthroughs.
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
