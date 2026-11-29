import { useMemo, useState } from 'react';
import { ORDERS } from './bigDataset.js';

const PAGE_SIZE = 15;

export default function BigDataTable() {
  const [query, setQuery] = useState('');
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? ORDERS.filter((row) => row.slice(0, 4).some((cell) => cell.toLowerCase().includes(q))) : ORDERS;
  }, [query]);
  const revenue = matches.reduce((sum, [, , , , units, price]) => sum + units * price, 0);

  return (
    <div className="stack" style={{ gap: '0.5rem' }}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <input placeholder="Filter by product, category, city..." value={query} onChange={(e) => setQuery(e.target.value)} />
        <span className="muted small">
          {matches.length.toLocaleString()} of {ORDERS.length.toLocaleString()} orders · {Math.round(revenue).toLocaleString()} € revenue
        </span>
      </div>
      <table>
        <thead><tr><th>Order</th><th>Product</th><th>Category</th><th>City</th><th>Units</th><th>Unit price</th></tr></thead>
        <tbody>
          {matches.slice(0, PAGE_SIZE).map(([id, product, category, city, units, price]) => (
            <tr key={id}><td className="mono">{id}</td><td>{product}</td><td>{category}</td><td>{city}</td><td>{units}</td><td>{price.toFixed(2)} €</td></tr>
          ))}
        </tbody>
      </table>
      <p className="muted small">
        Showing the first {PAGE_SIZE} rows. The whole dataset (~150 KB of source, <code>widgets/bigDataset.js</code>) came
        down in this component&apos;s chunk.
      </p>
    </div>
  );
}
