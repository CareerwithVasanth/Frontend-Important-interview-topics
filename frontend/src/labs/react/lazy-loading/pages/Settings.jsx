import { useState } from 'react';

// A NAMED export on purpose. React.lazy() expects a module with a default export, so the lazy() call for this page
// maps it: import('./pages/Settings.jsx').then((m) => ({ default: m.SettingsPage })).
export function SettingsPage() {
  const [emails, setEmails] = useState(true);
  return (
    <div>
      <h3>⚙️ Settings</h3>
      <div className="row">
        <label><input type="checkbox" checked={emails} onChange={(e) => setEmails(e.target.checked)} /> Weekly report emails</label>
        <label>Theme <select defaultValue="system"><option>system</option><option>light</option><option>dark</option></select></label>
      </div>
      <p className="muted small" style={{ marginTop: '0.5rem' }}>
        From <code>pages/Settings.jsx</code>, which only has a <b>named</b> export. See how its <code>lazy()</code> call
        turns it into the <code>default</code> that React expects.
      </p>
    </div>
  );
}
