import { useState } from 'react';

const COMMENT_SAMPLES = [
  {
    label: 'Plain comment',
    value: 'Could you check the status of my refund?',
  },
  {
    label: 'Markup-only test',
    value: '<strong>Refund approved</strong> — added by a customer',
  },
];

const STRIDE = [
  ['Spoofing', 'A stolen session is used to impersonate a support agent.', 'Protect session cookies; require re-authentication for sensitive actions.'],
  ['Tampering', 'A customer changes ticket data or submits an unexpected field.', 'Validate input and enforce allowed fields and state transitions on the server.'],
  ['Repudiation', 'An agent denies changing a refund or account status.', 'Record attributable, append-only audit events for sensitive operations.'],
  ['Information disclosure', 'Injected code reads data visible to the agent or makes authenticated requests.', 'Render untrusted text safely; minimize exposed data and use a restrictive CSP.'],
  ['Denial of service', 'Repeated or oversized comments consume application resources.', 'Enforce request, field-size and rate limits on the server.'],
  ['Elevation of privilege', 'A customer calls an admin-only endpoint directly.', 'Authorize every operation on the server; never trust hidden UI controls.'],
];

const VULNERABLE_CODE = `// The comment came from an untrusted customer.
commentElement.innerHTML = comment.body;`;

const FIXED_CODE = `// React escapes text interpolated into JSX.
<p>{comment.body}</p>

// For required rich text, sanitize against a strict allowlist
// with a maintained HTML sanitizer before rendering.`;

const SECURITY_HEADERS = `Set-Cookie: __Host-session=<opaque-id>; Path=/; Secure; HttpOnly; SameSite=Lax
Content-Security-Policy: default-src 'self'; script-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'`;

const AUTHORIZATION_CODE = `// Server-side route (illustrative)
const ticket = await tickets.findById(req.params.id);
const mayRead = req.user.role === 'support' || ticket?.ownerId === req.user.id;
if (!ticket || !mayRead) {
  return res.sendStatus(404);
}
return res.json(ticket);`;

function ThreatModelOverview() {
  return (
    <div className="stack">
      <section className="card">
        <h2>Start with the system, not a list of attacks</h2>
        <p>
          We are designing a support portal where customers submit tickets and support agents review them.
          A customer-controlled comment is stored, then later shown in an agent’s browser. That crossing of
          trust boundaries is the first place to ask: <b>what could go wrong, and what control would stop it?</b>
        </p>
        <div className="two-col" style={{ marginTop: '0.75rem' }}>
          <div>
            <h3>Data flow and trust boundaries</h3>
            <pre className="flow">{`Customer browser (untrusted)
  └─ POST ticket + comment
       ↓ validate, authenticate
Support API (trusted boundary)
  ├─ authorization + validation
  └─ store ticket/comment
       ↓ load stored content
Agent browser (trusted session, untrusted data)
  └─ render comment → possible unsafe HTML sink
       ↓ authenticated actions
Support API → customer / payment data`}</pre>
          </div>
          <div>
            <h3>Protect these assets</h3>
            <ul>
              <li>Customer personal data and payment/refund details</li>
              <li>Agent sessions and privileged support actions</li>
              <li>Ticket integrity, refund state and audit history</li>
            </ul>
            <h3>Trust boundaries to review</h3>
            <ul>
              <li>Browser input → API request</li>
              <li>API response → DOM rendering</li>
              <li>Authenticated browser → state-changing endpoint</li>
              <li>Portal → third-party scripts and embedded content</li>
            </ul>
          </div>
        </div>
      </section>

      <section className="card">
        <h2>STRIDE: turn the model into questions</h2>
        <p className="muted small">Use each category to ask a concrete question about this system, then name a control.</p>
        <div style={{ overflowX: 'auto' }}>
          <table>
            <thead>
              <tr><th>Threat</th><th>Example in this portal</th><th>Mitigation</th></tr>
            </thead>
            <tbody>
              {STRIDE.map(([threat, example, mitigation]) => (
                <tr key={threat}><td><b>{threat}</b></td><td>{example}</td><td>{mitigation}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function RenderingDemo() {
  const [mode, setMode] = useState('vulnerable');
  const [sample, setSample] = useState(0);
  const comment = COMMENT_SAMPLES[sample].value;

  return (
    <section className="card stack">
      <div>
        <h2>Hands-on: trace stored markup to the browser</h2>
        <p>
          Imagine a customer submits a comment and an agent opens the ticket later. The same stored value is
          rendered below with either an unsafe HTML sink or safe text rendering.
        </p>
      </div>

      <div className="row" role="group" aria-label="Choose a comment example">
        {COMMENT_SAMPLES.map((item, index) => (
          <button
            key={item.label}
            className={sample === index ? '' : 'secondary'}
            aria-pressed={sample === index}
            onClick={() => setSample(index)}
          >
            {item.label}
          </button>
        ))}
        <span className="muted small">Both examples are fixed, inert strings; this demo does not execute scripts.</span>
      </div>

      <div className="row" role="group" aria-label="Choose rendering mode">
        <button
          className={mode === 'vulnerable' ? '' : 'secondary'}
          aria-pressed={mode === 'vulnerable'}
          onClick={() => setMode('vulnerable')}
        >
          Show vulnerable pattern
        </button>
        <button
          className={mode === 'fixed' ? '' : 'secondary'}
          aria-pressed={mode === 'fixed'}
          onClick={() => setMode('fixed')}
        >
          Apply the fix
        </button>
        <span className={`badge ${mode === 'fixed' ? 'ok' : 'err'}`}>
          {mode === 'fixed' ? 'Safe text rendering' : 'Unsafe HTML rendering'}
        </span>
      </div>

      <div className="two-col">
        <div className="card">
          <h3>Customer-submitted value</h3>
          <pre>{comment}</pre>
        </div>
        <div className="card">
          <h3>What the agent sees</h3>
          {mode === 'fixed' ? (
            <p>{comment}</p>
          ) : (
            <p dangerouslySetInnerHTML={{ __html: comment }} />
          )}
          <p className="muted small" style={{ margin: 0 }}>
            {mode === 'fixed'
              ? 'React renders the value as text. Markup characters stay visible and are not interpreted as HTML.'
              : sample === 0
                ? 'This sample looks harmless, but the HTML sink still trusts every future comment.'
                : 'The markup is interpreted as HTML. Active attacker-controlled markup could execute in this origin.'}
          </p>
        </div>
      </div>

      <div className="two-col">
        <div>
          <h3>Before: trust the string as HTML</h3>
          <pre>{VULNERABLE_CODE}</pre>
        </div>
        <div>
          <h3>After: render untrusted input as text</h3>
          <pre>{FIXED_CODE}</pre>
        </div>
      </div>
      <p className="warn">
        <b>Why the impact matters:</b> script running in the portal’s origin may read page data and make
        authenticated requests as the agent. HttpOnly prevents reading the session cookie itself; it does not
        stop same-origin actions made by a compromised page.
      </p>
    </section>
  );
}

function DefenseInDepth() {
  return (
    <div className="stack">
      <section className="card">
        <h2>Layer the fix: safe rendering is necessary, not sufficient</h2>
        <div className="two-col">
          <div>
            <h3>Session and request protections</h3>
            <ul>
              <li>Use opaque server-managed sessions in <code>Secure</code>, <code>HttpOnly</code> cookies.</li>
              <li>Set an appropriate <code>SameSite</code> policy; use CSRF tokens and validate <code>Origin</code> for sensitive state changes.</li>
              <li>Rotate session identifiers after login and privilege changes; expire and revoke sessions server-side.</li>
              <li>Validate request shape and size on the server; do not rely on browser validation.</li>
            </ul>
          </div>
          <div>
            <h3>Authorization and browser policy</h3>
            <ul>
              <li>Check identity, role, resource ownership and allowed state transitions on every server request.</li>
              <li>Use a restrictive Content Security Policy as a backup barrier, not as a substitute for safe rendering.</li>
              <li>Minimize third-party scripts; they execute with the page’s origin privileges.</li>
              <li>Keep audit records for privileged actions and alert on suspicious access patterns.</li>
            </ul>
          </div>
        </div>
      </section>

      <div className="two-col">
        <section className="card">
          <h3>Example response headers</h3>
          <pre>{SECURITY_HEADERS}</pre>
          <p className="muted small" style={{ marginTop: '0.5rem' }}>
            If inline scripts are required, prefer a fresh unpredictable nonce per response over weakening
            the policy with <code>'unsafe-inline'</code>. Validate the policy in report-only mode before enforcing it.
          </p>
        </section>
        <section className="card">
          <h3>Authorization belongs on the server</h3>
          <pre>{AUTHORIZATION_CODE}</pre>
          <p className="muted small" style={{ marginTop: '0.5rem' }}>
            Hiding an admin button is a usability choice, not an access-control check. The API must make the
            decision for every request.
          </p>
        </section>
      </div>

      <section className="lesson" style={{ marginBottom: 0 }}>
        <b>🧪 Try the walkthrough</b>
        <ol className="steps">
          <li>In the rendering demo, select <b>Markup-only test</b> while the vulnerable pattern is active.</li>
          <li>Notice the markup is interpreted. The sample is deliberately inert; real attacker-controlled HTML can be more dangerous.</li>
          <li>Select <b>Apply the fix</b>. The same characters now appear as text, not markup.</li>
          <li>Explain the remaining controls: HttpOnly cookies limit cookie theft, CSRF controls protect cross-site requests, and server authorization limits what each request may do.</li>
        </ol>
      </section>
    </div>
  );
}

export function ThreatModelingLab() {
  const [activeTab, setActiveTab] = useState('model');

  return (
    <div className="stack">
      <header>
        <h2>🛡️ Frontend security threat modeling</h2>
        <p className="muted">Map assets and trust boundaries, then follow a stored-XSS threat from root cause to defense.</p>
      </header>
      <section className="lesson" style={{ marginBottom: 0 }}>
        <b>Chapter outcome:</b> trace untrusted data across a trust boundary, identify the security impact,
        and choose a defense that breaks the attack path.
      </section>
      <nav className="tabs sub-tabs" aria-label="Threat modeling chapter">
        <button className={activeTab === 'model' ? '' : 'secondary'} onClick={() => setActiveTab('model')}>
          Threat model
        </button>
        <button className={activeTab === 'demo' ? '' : 'secondary'} onClick={() => setActiveTab('demo')}>
          Working fix
        </button>
        <button className={activeTab === 'defenses' ? '' : 'secondary'} onClick={() => setActiveTab('defenses')}>
          Defense in depth
        </button>
      </nav>
      {activeTab === 'model' && <ThreatModelOverview />}
      {activeTab === 'demo' && <RenderingDemo />}
      {activeTab === 'defenses' && <DefenseInDepth />}
    </div>
  );
}
