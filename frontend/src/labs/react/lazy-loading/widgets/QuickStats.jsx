// Imported EAGERLY (a normal `import` at the top of LazyLoadingLab.jsx), so it is part of the main bundle that every
// visitor downloads, even visitors who never click "Show". Fine for something this small.
const STATS = [
  ['Orders today', 128],
  ['Open tickets', 7],
  ['Uptime', '99.98%'],
];

export function QuickStats() {
  return (
    <div className="timers" style={{ margin: 0 }}>
      {STATS.map(([label, value]) => (
        <div key={label} className="timer"><span className="muted small">{label}</span><b>{value}</b></div>
      ))}
    </div>
  );
}
