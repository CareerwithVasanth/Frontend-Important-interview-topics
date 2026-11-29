import { formatMoney, SALES } from './salesData.js';

export default function Dashboard() {
  const last = SALES[SALES.length - 1];
  const total = SALES.reduce((sum, s) => sum + s.revenue, 0);
  const tiles = [
    ['Orders in ' + last.month, last.orders],
    ['Revenue in ' + last.month, formatMoney(last.revenue)],
    ['Revenue, 6 months', formatMoney(total)],
  ];
  return (
    <div>
      <h3>📊 Dashboard</h3>
      <div className="timers">
        {tiles.map(([label, value]) => (
          <div key={label} className="timer"><span className="muted small">{label}</span><b>{value}</b></div>
        ))}
      </div>
      <p className="muted small">
        From <code>pages/Dashboard.jsx</code>. It imports <code>salesData.js</code>, which <b>Reports</b> also uses. In a
        production build that shared file becomes a third, shared chunk.
      </p>
    </div>
  );
}
