export function emitter() {
  const handlers = {};
  return {
    on(ev, fn) {
      (handlers[ev] ||= []).push(fn);
      return () => (handlers[ev] = handlers[ev].filter((f) => f !== fn));
    },
    emit(ev, ...args) {
      for (const fn of handlers[ev] || []) {
        try { fn(...args); } catch (e) { console.error(e); }
      }
    },
  };
}
