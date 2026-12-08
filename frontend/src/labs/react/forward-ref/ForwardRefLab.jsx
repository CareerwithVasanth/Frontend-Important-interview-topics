import { useRef, useState } from 'react';
import { EventLog } from '../../storage/EventLog.jsx';
import { useEventLog } from '../../storage/useEventLog.js';
import { CODE_FORWARD_FULL, CODE_HANDLE_FULL, CODE_REACT_18_FULL, CODE_REACT_19_FULL } from './codeSamples.js';
import { FormSection, ScrollableList } from './components/RealWorld.jsx';
import { ForwardedInput, HandleInput, PlainInput, PropRefInput } from './components/TextInputs.jsx';

// The global <pre> style wraps with break-all, which splits code mid-word. Scroll instead.
const CODE_STYLE = { whiteSpace: 'pre', wordBreak: 'normal', overflowX: 'auto' };
const LIST_ITEMS = Array.from({ length: 100 }, (_, i) => `Notification ${i}: build ${1000 + i} finished`);

const CODE_PROBLEM = `function CustomInput(props) {
  return <input type="text" />; // the ref is never attached to anything
}

function App() {
  const inputRef = useRef(null);
  // inputRef.current stays null.
  // React 18: ref is stripped from props + "Function components cannot be given refs" warning.
  // React 19: ref arrives as props.ref, but this component ignores it. No warning at all.
  return <CustomInput ref={inputRef} />;
}`;

const CODE_REAL_WORLD = `const FormSection = forwardRef(function FormSection(props, ref) {
  const nameRef = useRef(null);
  const emailRef = useRef(null);

  useImperativeHandle(ref, () => ({
    focusName() { nameRef.current.focus(); },
    getValues() { return { name: nameRef.current.value, email: emailRef.current.value }; },
    validate() { /* focus the first invalid input, return the invalid field names */ },
    reset() { nameRef.current.value = ''; emailRef.current.value = ''; },
  }), []);

  return <><input ref={nameRef} /><input ref={emailRef} /></>;
});

function SignupPage() {
  const formRef = useRef(null);
  function handleSubmit() {
    if (formRef.current.validate().length === 0) save(formRef.current.getValues());
  }
  // The parent never knows how many inputs there are or which one to focus.
}

// Same idea for a scroll container: the parent calls listRef.current.scrollToItem(42)
// without knowing anything about the <div> structure inside.`;

const REACT_18_VS_19 = [
  ['How the child receives ref', <>Second argument of the <code>forwardRef</code> render function: <code>(props, ref)</code></>, <>A regular prop: <code>function Input(&#123; ref &#125;)</code></>],
  [<><code>props.ref</code></>, <><code>undefined</code>: React strips <code>ref</code> out of props</>, 'The ref the parent passed'],
  [<>Ref on a function component without <code>forwardRef</code></>, <><code>ref.current</code> stays <code>null</code>, plus a &quot;Function components cannot be given refs&quot; warning</>, <>Works: the ref arrives as <code>props.ref</code>. Nothing happens only if the child ignores it</>],
  [<><code>forwardRef</code></>, 'Required', 'Still works, but not needed. Planned for deprecation in a future version'],
  [<><code>useImperativeHandle</code></>, 'Same hook, same arguments', 'Unchanged'],
  ['Parent code', <><code>useRef</code> + <code>&lt;Child ref=&#123;r&#125; /&gt;</code></>, 'Unchanged'],
  ['Callback ref cleanup', <>React calls the callback again with <code>null</code> on unmount</>, <>The callback can <b>return a cleanup function</b>, which React calls on unmount instead</>],
  [<>Reading <code>element.ref</code> (libraries that clone elements)</>, <><code>element.ref</code></>, <>Deprecated: read <code>element.props.ref</code></>],
  ['Class components', <>The ref points to the instance</>, <>Unchanged: <code>ref</code> is not passed as a prop to classes</>],
];

const SYNTAX = [
  ['ref', 'The ref received from the parent (second argument of forwardRef, or the ref prop in React 19)'],
  ['createHandle', 'A function that returns the object to expose. Its return value becomes ref.current'],
  ['dependencies', <>Optional. Like <code>useMemo</code>: the handle is re-created only when one of them changes. Leave it out and the handle is re-created after <b>every</b> render</>],
];

const COMPARISON = [
  ['What the parent gets', 'The full DOM node', 'A custom object with the methods you chose'],
  ['Encapsulation', '❌ The parent can do anything', '✅ The child controls the API'],
  ['Typical use', 'Simple DOM access: focus, scroll, measure', 'Components with several internal elements or state'],
  ['Risk', 'The parent can break the child’s internals', 'The parent is limited to the exposed methods'],
  ['Refactoring the child', 'Changing <input> to <textarea> may break parents', 'Free, as long as the handle keeps its shape'],
];

const WHEN = [
  ['The parent needs to focus a child input', <><code>forwardRef</code> (or <code>ref</code> as a prop in React 19)</>],
  ['The parent needs focus + clear + validate', <><code>forwardRef</code> + <code>useImperativeHandle</code></>],
  ['The parent needs to control the child’s text, color or visibility', 'Props (declarative)'],
  ['A library component that must limit what consumers can touch', <><code>forwardRef</code> + <code>useImperativeHandle</code></>],
  ['A class component', 'Works by default: the ref points to the class instance'],
];

const MISTAKES = [
  [
    <>Calling <code>useImperativeHandle(props.ref, ...)</code> in React 18 without <code>forwardRef</code></>,
    <>React 18 strips <code>ref</code> from props, so <code>props.ref</code> is <code>undefined</code> and the handle goes nowhere. Use <code>forwardRef</code>, or upgrade to React 19 where <code>ref</code> really is a prop.</>,
  ],
  [
    <>Using imperative methods for things that render</>,
    <><code>setColor()</code>, <code>setText()</code>, <code>show()</code>... If it changes what is on screen, pass a <b>prop</b>. Imperative handles are for actions outside the render cycle: focus, scroll, select, play, measure. Rule of thumb: <i>if it triggers a re-render, use props</i>.</>,
  ],
  [
    <>Mutating the DOM you received through <code>forwardRef</code></>,
    <>Setting <code>value</code>, <code>style</code> or removing nodes behind React&apos;s back makes the DOM and React state disagree (demo 2). Read and call methods, don&apos;t mutate.</>,
  ],
  [
    <>Reading <code>ref.current</code> during render</>,
    <>The handle (or DOM node) is attached during the <b>commit</b>, after render. Read it in event handlers or effects, never in the component body.</>,
  ],
  [
    <>Forgetting the dependency array</>,
    <>Without it the handle is rebuilt after every render. Harmless for small handles, but methods that read props need those props as dependencies, or they keep using stale values.</>,
  ],
];

const INTERVIEW = [
  ['What is forwardRef?', 'It lets a parent pass a ref through a function component to a DOM element (or another component) inside it. The ref arrives as the second argument after props.'],
  ['What is useImperativeHandle?', 'It customizes the value the parent gets through a ref. Instead of the raw DOM node, the child exposes a small, controlled API such as { focus(), clear() }.'],
  ['When would you use useImperativeHandle?', 'When a component has complex internals (several inputs, a scroll container, a video player) and the parent needs to trigger specific actions without access to the whole DOM structure.'],
  ['Why don’t function components get refs by default?', 'A ref on a class component points to its instance. A function component has no instance, so there is nothing to point to until the component decides what the ref means.'],
  ['Is forwardRef still needed in React 19?', 'No. React 19 passes ref as a regular prop to function components, and forwardRef is planned for deprecation. useImperativeHandle works the same either way.'],
];

function parentRunner(log) {
  // Runs one "parent" action, logs it, and turns any TypeError into a log line instead of a crash.
  return function run(label, action) {
    log.add('👆', `parent: ${label}`);
    try {
      action();
    } catch (error) {
      log.add('❌', `${error.name}: ${error.message}`);
    }
  };
}

function Demo({ title, children }) {
  return (
    <section className="card stack" style={{ gap: '0.5rem' }}>
      <h2>{title}</h2>
      {children}
    </section>
  );
}

function ProblemDemo({ log }) {
  const inputRef = useRef(null);
  const run = parentRunner(log);

  return (
    <Demo title="1 · The problem: refs don’t pass through">
      <p>
        <code>ref</code> is not a regular prop. On a DOM element it points to the node, on a class component to the
        instance. A <b>function component has no instance</b>, so <code>&lt;CustomInput ref=&#123;inputRef&#125; /&gt;</code>{' '}
        gives you nothing unless the component decides where that ref should go.
      </p>
      <PlainInput ref={inputRef} placeholder="A plain function component" />
      <div className="row">
        <button className="secondary" onClick={() => run('inspect inputRef.current', () => log.add('🔎', `inputRef.current is ${String(inputRef.current)}`))}>
          Inspect ref.current
        </button>
        <button onClick={() => run('inputRef.current.focus()', () => inputRef.current.focus())}>Focus it</button>
      </div>
      <pre style={CODE_STYLE}>{CODE_PROBLEM}</pre>
    </Demo>
  );
}

function ForwardRefDemo({ log }) {
  const inputRef = useRef(null);
  const [instance, setInstance] = useState(0);
  const [renders, setRenders] = useState(0);
  const run = parentRunner(log);

  function inspect() {
    const node = inputRef.current;
    let members = 0;
    for (const _key in node) members += 1;
    console.log('forwardRef demo: inputRef.current =', node);
    log.add('🔎', `inputRef.current is <${node.tagName.toLowerCase()}> (${node.constructor.name}): ${members} properties and methods the parent can use. Logged to the console.`);
  }

  return (
    <Demo title="2 · forwardRef: the parent gets the DOM node">
      <p>
        <code>forwardRef</code> wraps the component and hands the ref over as the <b>second argument</b>. The child attaches
        it to its <code>&lt;input&gt;</code>, so the parent can call <code>.focus()</code>. But it gets the <b>whole</b> node:
        type something, then try the 😬 buttons.
      </p>
      {/* `renders` is not used by the child. A new value just makes the memoized child render again. */}
      <ForwardedInput key={instance} ref={inputRef} renders={renders} placeholder="Type a few words" />
      <div className="row">
        <button className="secondary" onClick={() => run('inspect inputRef.current', inspect)}>Inspect ref.current</button>
        <button onClick={() => run('inputRef.current.focus()', () => inputRef.current.focus())}>✅ focus()</button>
        <button
          className="secondary danger"
          onClick={() => run("inputRef.current.style.outline = '3px solid red'", () => { inputRef.current.style.outline = '3px solid red'; })}
        >
          😬 style.outline
        </button>
        <button
          className="secondary danger"
          onClick={() => run("inputRef.current.value = 'set by the parent'", () => {
            inputRef.current.value = 'set by the parent';
            log.add('⚠️', 'The box changed but React state did not: the badge still shows the old value.');
          })}
        >
          😬 value = …
        </button>
        <button className="secondary danger" onClick={() => run('inputRef.current.disabled = true', () => { inputRef.current.disabled = true; })}>
          😬 disabled = true
        </button>
        <button
          className="secondary"
          onClick={() => {
            setRenders((n) => n + 1);
            log.add('🔄', 'Re-rendered the child: React writes its state back into the controlled input, so a parent-set value is lost.');
          }}
        >
          Re-render child
        </button>
        <button className="secondary" onClick={() => { setInstance((n) => n + 1); log.add('♻️', 'Remounted the child: a brand new <input> node'); }}>
          Reset child
        </button>
      </div>
      <p className="muted small">
        The child never asked for any of this. After <b>value = …</b> the box and the badge (rendered from React state)
        disagree, and the next re-render silently throws the parent&apos;s value away. The outline and{' '}
        <code>disabled</code> survive re-renders because React doesn&apos;t manage them here. That is the encapsulation
        problem <code>useImperativeHandle</code> solves.
      </p>
      <h3 style={{ marginTop: '0.5rem' }}>Complete code</h3>
      <p className="muted small">The whole demo as one file: the child, the parent and every button above (minus the ref log).</p>
      <pre style={CODE_STYLE}>{CODE_FORWARD_FULL}</pre>
    </Demo>
  );
}

function ImperativeHandleDemo({ log }) {
  const inputRef = useRef(null);
  const [maxLength, setMaxLength] = useState(20);
  const run = parentRunner(log);

  function inspect() {
    console.log('useImperativeHandle demo: inputRef.current =', inputRef.current);
    log.add('🔎', `inputRef.current is { ${Object.keys(inputRef.current).join(', ')} }. Logged to the console.`);
  }

  return (
    <Demo title="3 · useImperativeHandle: the child decides what the parent gets">
      <p>
        The child keeps the real <code>&lt;input&gt;</code> in a <b>local ref</b> and passes the parent&apos;s ref to{' '}
        <code>useImperativeHandle</code>. Whatever <code>createHandle</code> returns becomes <code>ref.current</code>: here{' '}
        <code>&#123; focus, clear, isValid &#125;</code> and nothing else.
      </p>
      <HandleInput ref={inputRef} maxLength={maxLength} onLog={log.add} placeholder="Type a few words" />
      <div className="row">
        <button className="secondary" onClick={() => run('inspect inputRef.current', inspect)}>Inspect ref.current</button>
        <button onClick={() => run('inputRef.current.focus()', () => inputRef.current.focus())}>✅ focus()</button>
        <button onClick={() => run('inputRef.current.clear()', () => inputRef.current.clear())}>✅ clear()</button>
        <button onClick={() => run('inputRef.current.isValid()', () => inputRef.current.isValid())}>✅ isValid()</button>
        <button
          className="secondary danger"
          onClick={() => run("inputRef.current.style.outline = '3px solid red'", () => { inputRef.current.style.outline = '3px solid red'; })}
        >
          ❌ style.outline
        </button>
        <button className="secondary danger" onClick={() => run('inputRef.current.remove()', () => inputRef.current.remove())}>❌ remove()</button>
      </div>
      <div className="row">
        <label>
          maxLength prop
          <select value={maxLength} onChange={(e) => setMaxLength(Number(e.target.value))}>
            <option value={20}>20</option>
            <option value={10}>10</option>
          </select>
        </label>
        <span className="muted small">It is in the dependency array, so changing it builds a new handle (🔁 in the log).</span>
      </div>
      <h3 style={{ marginTop: '0.5rem' }}>Complete code</h3>
      <p className="muted small">The whole demo as one file: the child, the parent and every button above (minus the ref log).</p>
      <pre style={CODE_STYLE}>{CODE_HANDLE_FULL}</pre>
      <table>
        <thead><tr><th>Parameter</th><th>Purpose</th></tr></thead>
        <tbody>
          {SYNTAX.map(([name, text]) => <tr key={name}><td><code>{name}</code></td><td>{text}</td></tr>)}
        </tbody>
      </table>
      <p className="muted small">
        Syntax: <code>useImperativeHandle(ref, createHandle, [dependencies])</code>
      </p>
    </Demo>
  );
}

function RealWorldDemo({ log }) {
  const formRef = useRef(null);
  const listRef = useRef(null);
  const [item, setItem] = useState(42);
  const run = parentRunner(log);

  function submit() {
    const invalid = formRef.current.validate();
    if (invalid.length === 0) log.add('✅', `parent: saved ${JSON.stringify(formRef.current.getValues())}`);
  }

  function reset() {
    formRef.current.reset();
    formRef.current.focusName();
  }

  return (
    <Demo title="4 · Real-world: a form section and a scroll container">
      <p>
        Handles shine when a component has <b>several</b> internal elements. The page below only knows{' '}
        <code>validate()</code>, <code>getValues()</code>, <code>reset()</code> and <code>focusName()</code>. It never touches
        an <code>&lt;input&gt;</code>, so the form can add a phone field tomorrow without breaking it.
      </p>
      <FormSection ref={formRef} onLog={log.add} />
      <div className="row">
        <button onClick={() => run('formRef.current.validate() → getValues()', submit)}>Submit</button>
        <button className="secondary" onClick={() => run('formRef.current.reset() → focusName()', reset)}>Reset</button>
        <button className="secondary" onClick={() => run('formRef.current.focusEmail()', () => formRef.current.focusEmail())}>Focus email</button>
      </div>
      <p className="muted small">Submit with an empty form: the child focuses the first invalid field by itself.</p>

      <h3 style={{ marginTop: '0.5rem' }}>Scroll container</h3>
      <ScrollableList ref={listRef} items={LIST_ITEMS} onLog={log.add} />
      <div className="row">
        <button className="secondary" onClick={() => run('listRef.current.scrollToTop()', () => listRef.current.scrollToTop())}>scrollToTop()</button>
        <button className="secondary" onClick={() => run('listRef.current.scrollToBottom()', () => listRef.current.scrollToBottom())}>scrollToBottom()</button>
        <input type="number" min={0} max={LIST_ITEMS.length - 1} value={item} onChange={(e) => setItem(Number(e.target.value))} style={{ width: '5rem' }} />
        <button className="secondary" onClick={() => run(`listRef.current.scrollToItem(${item})`, () => listRef.current.scrollToItem(item))}>scrollToItem()</button>
      </div>
      <pre style={CODE_STYLE}>{CODE_REAL_WORLD}</pre>
    </Demo>
  );
}

function React19Demo({ log }) {
  const inputRef = useRef(null);
  const run = parentRunner(log);

  return (
    <Demo title="5 · React 19: ref is just a prop">
      <p>
        This lab runs React 19, where function components receive <code>ref</code> as a <b>regular prop</b>. The input below
        has no <code>forwardRef</code> at all, yet the parent gets a handle exactly like demo 3.{' '}
        <code>forwardRef</code> still works (demos 2 to 4 use it), but new code no longer needs it.
      </p>
      <PropRefInput ref={inputRef} onLog={log.add} placeholder="function PropRefInput({ ref })" />
      <div className="row">
        <button className="secondary" onClick={() => run('inspect inputRef.current', () => log.add('🔎', `inputRef.current is { ${Object.keys(inputRef.current).join(', ')} }`))}>
          Inspect ref.current
        </button>
        <button onClick={() => run('inputRef.current.focus()', () => inputRef.current.focus())}>focus()</button>
        <button onClick={() => run('inputRef.current.clear()', () => inputRef.current.clear())}>clear()</button>
      </div>
      <h3 style={{ marginTop: '0.5rem' }}>React 18 vs React 19: what changed</h3>
      <table>
        <thead><tr><th /><th>React 18</th><th>React 19</th></tr></thead>
        <tbody>
          {REACT_18_VS_19.map(([aspect, before, after], i) => <tr key={i}><td><b>{aspect}</b></td><td>{before}</td><td>{after}</td></tr>)}
        </tbody>
      </table>
      <p className="muted small">
        The two files below build the same app. Only the children change: <code>forwardRef(function (props, ref))</code>{' '}
        becomes <code>function (&#123; ref &#125;)</code>. The <code>useImperativeHandle</code> call and the whole parent stay identical.
      </p>
      <h3 style={{ marginTop: '0.5rem' }}>Complete code: React 18</h3>
      <pre style={CODE_STYLE}>{CODE_REACT_18_FULL}</pre>
      <h3 style={{ marginTop: '0.5rem' }}>Complete code: React 19</h3>
      <pre style={CODE_STYLE}>{CODE_REACT_19_FULL}</pre>
    </Demo>
  );
}

export function ForwardRefLab() {
  const log = useEventLog();

  return (
    <div className="stack">
      <section className="card">
        <h2>Why a parent would want a ref to a child</h2>
        <p>
          React is declarative: the parent passes <b>props</b> and the child renders. A few things are not &quot;what to
          render&quot; but <b>actions</b> on a DOM node: focus an input, scroll a list, play a video, measure a box. For
          those the parent needs a <b>ref</b>. <code>forwardRef</code> passes that ref through a component, and{' '}
          <code>useImperativeHandle</code> lets the component choose what the ref exposes.
        </p>
      </section>

      <section className="lesson" style={{ marginBottom: 0 }}>
        <b>How to watch it happen</b>
        <ol className="steps">
          <li>Every button is something the <b>parent</b> does with its ref (👆). Methods that run inside the <b>child</b> log 🧩, and errors log ❌.</li>
          <li>Open DevTools → <b>Console</b> and click <b>Inspect ref.current</b> in demos 2 and 3: a whole <code>HTMLInputElement</code> versus a plain object with three methods.</li>
          <li>Open DevTools → <b>Elements</b> while clicking the 😬 buttons in demo 2: the parent edits the child&apos;s <code>&lt;input&gt;</code> attributes and styles directly.</li>
        </ol>
      </section>

      <div className="two-col">
        <div className="stack">
          <ProblemDemo log={log} />
          <ForwardRefDemo log={log} />
          <ImperativeHandleDemo log={log} />
          <RealWorldDemo log={log} />
          <React19Demo log={log} />
        </div>
        <div className="sticky">
          <EventLog title="Ref log" entries={log.entries} onClear={log.clear} empty="Click any button on the left." />
        </div>
      </div>

      <section className="card">
        <h2><code>forwardRef</code> vs <code>forwardRef</code> + <code>useImperativeHandle</code></h2>
        <table>
          <thead><tr><th /><th><code>forwardRef</code> alone</th><th>+ <code>useImperativeHandle</code></th></tr></thead>
          <tbody>
            {COMPARISON.map(([aspect, a, b]) => <tr key={aspect}><td><b>{aspect}</b></td><td>{a}</td><td>{b}</td></tr>)}
          </tbody>
        </table>
      </section>

      <section className="card">
        <h2>When to use what</h2>
        <table>
          <thead><tr><th>Scenario</th><th>Approach</th></tr></thead>
          <tbody>
            {WHEN.map(([scenario, approach]) => <tr key={scenario}><td>{scenario}</td><td>{approach}</td></tr>)}
          </tbody>
        </table>
        <p className="muted small" style={{ marginTop: '0.5rem' }}>
          Rule of thumb: if it triggers a re-render, use props. If it is a DOM action, use an imperative handle.
        </p>
      </section>

      <section className="card">
        <h2>Common mistakes</h2>
        <table>
          <tbody>
            {MISTAKES.map(([mistake, fix], i) => <tr key={i}><td style={{ width: '32%' }}><b>{mistake}</b></td><td>{fix}</td></tr>)}
          </tbody>
        </table>
      </section>

      <section className="card">
        <h2>Interview one-liners</h2>
        <table>
          <tbody>
            {INTERVIEW.map(([q, a]) => <tr key={q}><td style={{ width: '32%' }}><b>{q}</b></td><td>{a}</td></tr>)}
          </tbody>
        </table>
        <p className="lesson" style={{ marginTop: '0.75rem', marginBottom: 0 }}>
          <b>Key takeaway:</b> <code>forwardRef</code> passes a ref from parent to child. <code>useImperativeHandle</code> lets
          the child control what the parent sees through that ref: a clean, limited API instead of raw DOM access. Use props
          for rendering, imperative handles for DOM actions.
        </p>
      </section>
    </div>
  );
}
