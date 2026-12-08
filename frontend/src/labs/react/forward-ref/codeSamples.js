// Complete, copy-paste-ready versions of demos 2, 3 and 5. Each one is a whole file: imports, child, parent.

export const CODE_FORWARD_FULL = `import { forwardRef, useRef, useState } from 'react';

// Child: forwards the parent's ref straight to its <input>.
const CustomInput = forwardRef(function CustomInput({ placeholder }, ref) {
  //                                                ^ ref is the SECOND argument, after props
  const [value, setValue] = useState(''); // the child's own state

  return (
    <div>
      <input
        ref={ref}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder={placeholder}
      />
      <p>React state: "{value}" ({value.length}/20)</p>
    </div>
  );
});

// Parent: inputRef.current IS the child's <input> DOM node.
export default function App() {
  const inputRef = useRef(null);
  const [, forceRender] = useState(0);
  const [instance, setInstance] = useState(0);

  return (
    <>
      <CustomInput key={instance} ref={inputRef} placeholder="Type a few words" />

      {/* Logs <input>: an HTMLInputElement with 400+ properties and methods */}
      <button onClick={() => console.log(inputRef.current)}>Inspect ref.current</button>

      {/* ✅ What we wanted */}
      <button onClick={() => inputRef.current.focus()}>✅ focus()</button>

      {/* 😬 Also allowed: the parent can do ANYTHING to the child's node */}
      <button onClick={() => { inputRef.current.style.outline = '3px solid red'; }}>
        😬 style.outline
      </button>
      {/* 😬 The box changes, but the child's state (the <p>) does not */}
      <button onClick={() => { inputRef.current.value = 'set by the parent'; }}>
        😬 value = …
      </button>
      <button onClick={() => { inputRef.current.disabled = true; }}>
        😬 disabled = true
      </button>
      {/* 😬 Even inputRef.current.remove() would work, behind React's back */}

      {/* React writes its state back into the controlled input: the parent's value is lost.
          The outline and disabled stay, because React doesn't manage them here. */}
      <button onClick={() => forceRender((n) => n + 1)}>Re-render child</button>

      {/* A new key = a brand new <input> node, without any of the parent's changes */}
      <button onClick={() => setInstance((n) => n + 1)}>Reset child</button>
    </>
  );
}`;

export const CODE_HANDLE_FULL = `import { forwardRef, useImperativeHandle, useRef, useState } from 'react';

// Child: keeps the <input> private and exposes only three methods.
const CustomInput = forwardRef(function CustomInput({ maxLength, placeholder }, ref) {
  const localRef = useRef(null); // the real <input>, never shared with the parent
  const [value, setValue] = useState('');

  // Whatever this function returns becomes the parent's ref.current.
  useImperativeHandle(
    ref,
    () => ({
      focus() {
        localRef.current.focus();
      },
      clear() {
        setValue(''); // through React state, so the UI stays correct
        localRef.current.focus();
      },
      isValid() {
        const length = localRef.current.value.length;
        return length > 0 && length <= maxLength;
      },
    }),
    [maxLength], // build a new handle only when maxLength changes
  );

  return (
    <div>
      <input
        ref={localRef}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder={placeholder}
      />
      <p>React state: "{value}" ({value.length}/{maxLength})</p>
    </div>
  );
});

// Parent: inputRef.current is { focus, clear, isValid } and nothing else.
export default function App() {
  const inputRef = useRef(null);
  const [maxLength, setMaxLength] = useState(20);

  function tryIt(action) {
    try {
      action();
    } catch (error) {
      console.error(error); // TypeError: that property or method was never exposed
    }
  }

  return (
    <>
      <CustomInput ref={inputRef} maxLength={maxLength} placeholder="Type a few words" />

      {/* Logs { focus, clear, isValid } */}
      <button onClick={() => console.log(inputRef.current)}>Inspect ref.current</button>

      <button onClick={() => inputRef.current.focus()}>✅ focus()</button>
      <button onClick={() => inputRef.current.clear()}>✅ clear()</button>
      <button onClick={() => console.log(inputRef.current.isValid())}>✅ isValid()</button>

      {/* ❌ TypeError: Cannot set properties of undefined (setting 'outline') */}
      <button onClick={() => tryIt(() => { inputRef.current.style.outline = '3px solid red'; })}>
        ❌ style.outline
      </button>
      {/* ❌ TypeError: inputRef.current.remove is not a function */}
      <button onClick={() => tryIt(() => inputRef.current.remove())}>❌ remove()</button>

      {/* maxLength is a dependency, so changing it gives the parent a new handle */}
      <label>
        maxLength prop
        <select value={maxLength} onChange={(e) => setMaxLength(Number(e.target.value))}>
          <option value={20}>20</option>
          <option value={10}>10</option>
        </select>
      </label>
    </>
  );
}`;

// Demo 5: the same app written for React 18 and for React 19. Only the children change.

export const CODE_REACT_18_FULL = `// React 18
import { forwardRef, useImperativeHandle, useRef, useState } from 'react';

// 1. Forward the ref straight to a DOM node.
const PlainInput = forwardRef(function PlainInput(props, ref) {
  //                                                    ^ ref is a separate SECOND argument
  return <input ref={ref} {...props} />;
});

// 2. Expose a custom handle instead of the DOM node.
const CustomInput = forwardRef(function CustomInput({ placeholder }, ref) {
  const localRef = useRef(null);
  const [value, setValue] = useState('');

  useImperativeHandle(ref, () => ({
    focus() {
      localRef.current.focus();
    },
    clear() {
      setValue('');
    },
  }), []);

  return (
    <input
      ref={localRef}
      value={value}
      onChange={(e) => setValue(e.target.value)}
      placeholder={placeholder}
    />
  );
});

// ❌ Without forwardRef, React 18 strips ref from props:
// function BrokenInput(props) {
//   return <input ref={props.ref} />; // props.ref is undefined
// }
// <BrokenInput ref={someRef} /> → someRef.current stays null, and React warns:
// "Function components cannot be given refs. Did you mean to use React.forwardRef()?"

// Parent
export default function App() {
  const plainRef = useRef(null);  // will be the <input> DOM node
  const handleRef = useRef(null); // will be { focus, clear }

  return (
    <>
      <PlainInput ref={plainRef} placeholder="PlainInput" />
      <button onClick={() => plainRef.current.focus()}>Focus PlainInput</button>

      <CustomInput ref={handleRef} placeholder="CustomInput" />
      <button onClick={() => handleRef.current.focus()}>focus()</button>
      <button onClick={() => handleRef.current.clear()}>clear()</button>
      <button onClick={() => console.log(handleRef.current)}>Inspect ref.current</button>
    </>
  );
}`;

export const CODE_REACT_19_FULL = `// React 19
import { useImperativeHandle, useRef, useState } from 'react'; // no forwardRef import

// 1. Forward the ref straight to a DOM node.
function PlainInput({ ref, ...props }) {
  //                 ^ ref is a regular prop, destructured like any other
  return <input ref={ref} {...props} />;
}

// 2. Expose a custom handle instead of the DOM node.
function CustomInput({ ref, placeholder }) {
  const localRef = useRef(null);
  const [value, setValue] = useState('');

  useImperativeHandle(ref, () => ({ // same hook, same arguments
    focus() {
      localRef.current.focus();
    },
    clear() {
      setValue('');
    },
  }), []);

  return (
    <input
      ref={localRef}
      value={value}
      onChange={(e) => setValue(e.target.value)}
      placeholder={placeholder}
    />
  );
}

// Parent: identical to React 18. Nothing changes on the parent side.
export default function App() {
  const plainRef = useRef(null);  // will be the <input> DOM node
  const handleRef = useRef(null); // will be { focus, clear }

  return (
    <>
      <PlainInput ref={plainRef} placeholder="PlainInput" />
      <button onClick={() => plainRef.current.focus()}>Focus PlainInput</button>

      <CustomInput ref={handleRef} placeholder="CustomInput" />
      <button onClick={() => handleRef.current.focus()}>focus()</button>
      <button onClick={() => handleRef.current.clear()}>clear()</button>
      <button onClick={() => console.log(handleRef.current)}>Inspect ref.current</button>
    </>
  );
}

// New in React 19: a callback ref can return a cleanup function.
// <input ref={(node) => {
//   node.focus();
//   return () => console.log('removed'); // runs on unmount, instead of calling the ref with null
// }} />`;
