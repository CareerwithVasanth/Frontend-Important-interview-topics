// Imported by BOTH Dashboard.jsx and Reports.jsx. In a production build the bundler moves a module shared by two
// lazy chunks into its own small shared chunk, so it is downloaded once, by whichever page you open first.
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'];

export const SALES = [
  { month: 'Jan', orders: 412, revenue: 18240, refunds: 6 },
  { month: 'Feb', orders: 388, revenue: 17105, refunds: 9 },
  { month: 'Mar', orders: 471, revenue: 21980, refunds: 4 },
  { month: 'Apr', orders: 505, revenue: 23410, refunds: 11 },
  { month: 'May', orders: 538, revenue: 25075, refunds: 7 },
  { month: 'Jun', orders: 590, revenue: 28320, refunds: 5 },
];

export function formatMoney(value) {
  return value.toLocaleString(undefined, { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
}
