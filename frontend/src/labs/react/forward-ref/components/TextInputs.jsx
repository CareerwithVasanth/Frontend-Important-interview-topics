import { forwardRef, memo, useImperativeHandle, useRef, useState } from 'react';

// Every input below is a controlled input with its own state. The badge under it is rendered from that state,
// so when the parent changes the DOM node behind React's back, the badge shows the mismatch.
function Counter({ value, maxLength }) {
  const tooLong = value.length > maxLength;
  return (
    <span className={`badge ${tooLong ? 'err' : 'neutral'}`} style={{ alignSelf: 'flex-start' }}>
      React state: &quot;{value}&quot; ({value.length}/{maxLength})
    </span>
  );
}

// 1. The problem: a plain function component. In React 19 `ref` arrives as a normal prop,
// but this component never reads it, so the parent's ref stays null. (React 18 dropped it and warned.)
export function PlainInput({ placeholder }) {
  const [value, setValue] = useState('');
  return (
    <div className="stack" style={{ gap: '0.25rem' }}>
      <input value={value} onChange={(e) => setValue(e.target.value)} placeholder={placeholder} />
      <Counter value={value} maxLength={20} />
    </div>
  );
}

// 2. forwardRef: the ref goes straight to the <input>, so the parent gets the raw DOM node.
// memo() keeps the ref log's re-renders from reaching this child, so a DOM change made by the parent stays visible
// until the child really re-renders (then React writes its own value back into the controlled input).
export const ForwardedInput = memo(forwardRef(function ForwardedInput({ placeholder }, ref) {
  const [value, setValue] = useState('');
  return (
    <div className="stack" style={{ gap: '0.25rem' }}>
      <input ref={ref} value={value} onChange={(e) => setValue(e.target.value)} placeholder={placeholder} />
      <Counter value={value} maxLength={20} />
    </div>
  );
}));

// 3. forwardRef + useImperativeHandle: the <input> stays private (localRef), the parent only gets the handle.
export const HandleInput = forwardRef(function HandleInput({ placeholder, maxLength = 20, onLog }, ref) {
  const localRef = useRef(null);
  const [value, setValue] = useState('');
  const loggedMaxLength = useRef(null);

  useImperativeHandle(
    ref,
    () => {
      // Dedupe so StrictMode's double mount in dev logs once, and only real dependency changes show up.
      if (loggedMaxLength.current !== maxLength) {
        onLog?.('🔁', `child: useImperativeHandle built a new handle (maxLength = ${maxLength})`);
        loggedMaxLength.current = maxLength;
      }
      return {
        focus() {
          onLog?.('🧩', 'child: focus() → localRef.current.focus()');
          localRef.current.focus();
        },
        clear() {
          onLog?.('🧩', "child: clear() → setValue('') (React state, so the badge stays correct)");
          setValue('');
          localRef.current.focus();
        },
        isValid() {
          // For a controlled input the DOM value and the state are the same thing.
          const length = localRef.current.value.length;
          const ok = length > 0 && length <= maxLength;
          onLog?.('🧩', `child: isValid() → ${length} chars, max ${maxLength} → ${ok}`);
          return ok;
        },
      };
    },
    [maxLength, onLog],
  );

  return (
    <div className="stack" style={{ gap: '0.25rem' }}>
      <input ref={localRef} value={value} onChange={(e) => setValue(e.target.value)} placeholder={placeholder} />
      <Counter value={value} maxLength={maxLength} />
    </div>
  );
});

// 4. React 19: no forwardRef. `ref` is just a prop, and useImperativeHandle works exactly the same.
export function PropRefInput({ ref, placeholder, onLog }) {
  const localRef = useRef(null);
  const [value, setValue] = useState('');

  useImperativeHandle(ref, () => ({
    focus() {
      onLog?.('🧩', 'child (ref as a prop): focus()');
      localRef.current.focus();
    },
    clear() {
      onLog?.('🧩', "child (ref as a prop): clear() → setValue('')");
      setValue('');
    },
  }), [onLog]);

  return (
    <div className="stack" style={{ gap: '0.25rem' }}>
      <input ref={localRef} value={value} onChange={(e) => setValue(e.target.value)} placeholder={placeholder} />
      <Counter value={value} maxLength={20} />
    </div>
  );
}
