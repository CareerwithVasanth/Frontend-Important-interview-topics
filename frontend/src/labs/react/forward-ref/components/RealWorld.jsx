import { forwardRef, useImperativeHandle, useRef } from 'react';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Uncontrolled inputs on purpose: the values live in the DOM, and the parent reads them through the handle.
export const FormSection = forwardRef(function FormSection({ onLog }, ref) {
  const nameRef = useRef(null);
  const emailRef = useRef(null);

  useImperativeHandle(ref, () => ({
    focusName() {
      nameRef.current.focus();
    },
    focusEmail() {
      emailRef.current.focus();
    },
    getValues() {
      return { name: nameRef.current.value.trim(), email: emailRef.current.value.trim() };
    },
    // Returns the errors and focuses the first invalid field, so the parent never needs to know which input that is.
    validate() {
      const errors = [];
      if (!nameRef.current.value.trim()) errors.push(['name', nameRef]);
      if (!EMAIL.test(emailRef.current.value.trim())) errors.push(['email', emailRef]);
      errors[0]?.[1].current.focus();
      onLog?.('🧩', `child: validate() → ${errors.length ? `invalid: ${errors.map(([f]) => f).join(', ')} (focused ${errors[0][0]})` : 'all good'}`);
      return errors.map(([field]) => field);
    },
    reset() {
      nameRef.current.value = '';
      emailRef.current.value = '';
      onLog?.('🧩', 'child: reset() cleared both inputs');
    },
  }), [onLog]);

  return (
    <div className="form-grid" style={{ marginBottom: 0 }}>
      <label>Name<input ref={nameRef} placeholder="Ada Lovelace" /></label>
      <label>Email<input ref={emailRef} placeholder="ada@example.com" /></label>
    </div>
  );
});

export const ScrollableList = forwardRef(function ScrollableList({ items, onLog }, ref) {
  const containerRef = useRef(null);

  useImperativeHandle(ref, () => {
    const scrollTo = (top) => containerRef.current.scrollTo({ top, behavior: 'smooth' });
    return {
      scrollToTop() {
        onLog?.('🧩', 'child: scrollToTop() → container.scrollTo({ top: 0 })');
        scrollTo(0);
      },
      scrollToBottom() {
        onLog?.('🧩', 'child: scrollToBottom() → container.scrollTo({ top: scrollHeight })');
        scrollTo(containerRef.current.scrollHeight);
      },
      scrollToItem(index) {
        const row = containerRef.current.children[index];
        if (!row) return onLog?.('⚠️', `child: scrollToItem(${index}) → no such row`);
        onLog?.('🧩', `child: scrollToItem(${index}) → finds row ${index} in its own DOM`);
        scrollTo(row.offsetTop);
      },
    };
  }, [onLog]);

  return (
    <div ref={containerRef} className="scroll-list">
      {items.map((item, i) => <div key={i}><span className="muted">#{i}</span> {item}</div>)}
    </div>
  );
});
