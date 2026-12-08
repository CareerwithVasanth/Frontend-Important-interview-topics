// Plain JavaScript: no React, no JSX, nothing to render. It stands in for a non-UI library such as a CSV/Excel
// exporter, a date or crypto library, or a markdown parser. Only a dynamic import() points at this file, so the
// bundler puts it in its own chunk (statistics-[hash].js), and nobody downloads it until that import() runs.

function percentile(sorted, p) {
  if (sorted.length === 0) return NaN;
  const rank = (p / 100) * (sorted.length - 1);
  const low = Math.floor(rank);
  const high = Math.ceil(rank);
  return sorted[low] + (sorted[high] - sorted[low]) * (rank - low);
}

export function summarize(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const count = sorted.length;
  const mean = sorted.reduce((sum, v) => sum + v, 0) / count;
  const variance = sorted.reduce((sum, v) => sum + (v - mean) ** 2, 0) / count;
  return {
    count,
    min: sorted[0],
    max: sorted[count - 1],
    mean,
    stdDev: Math.sqrt(variance),
    p50: percentile(sorted, 50),
    p95: percentile(sorted, 95),
    p99: percentile(sorted, 99),
  };
}

// Simulated API response times in ms: mostly fast, with a slow tail.
export function fakeResponseTimes(count) {
  return Array.from({ length: count }, () => {
    const base = 80 + Math.random() * 120;
    return Math.round(Math.random() < 0.06 ? base * (3 + Math.random() * 4) : base);
  });
}
