import { formatMoney, SALES } from './salesData.js';

export default function Reports() {
  return (
    <div>
      <h3>📈 Reports</h3>
      <table>
        <thead><tr><th>Month</th><th>Orders</th><th>Revenue</th><th>Refunds</th></tr></thead>
        <tbody>
          {SALES.map((s) => (
            <tr key={s.month}><td>{s.month}</td><td>{s.orders}</td><td>{formatMoney(s.revenue)}</td><td>{s.refunds}</td></tr>
          ))}
        </tbody>
      </table>
      <p className="muted small" style={{ marginTop: '0.5rem' }}>
        From <code>pages/Reports.jsx</code>. If you opened Dashboard first, the shared <code>salesData.js</code> is already
        loaded, so only the Reports chunk is requested now.
      </p>
    </div>
  );
}
