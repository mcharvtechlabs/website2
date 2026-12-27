/** Undo / redo for the editor: snapshots of the whole editing state. */
export interface History<T> {
  past: T[];
  present: T;
  future: T[];
}

const LIMIT = 100;

export const createHistory = <T>(present: T): History<T> => ({ past: [], present, future: [] });

/** A finished change (button, field, end of a drag): can be undone. */
export function commit<T>(h: History<T>, next: T): History<T> {
  if (Object.is(next, h.present)) return h;
  return { past: [...h.past, h.present].slice(-LIMIT), present: next, future: [] };
}

/** A change in progress (mouse moving during a drag): replaces the present, no undo step. */
export const replace = <T>(h: History<T>, next: T): History<T> => ({ ...h, present: next });

/** Remembers the state before a drag starts, so the whole drag is one undo step. */
export const checkpoint = <T>(h: History<T>): History<T> => ({ past: [...h.past, h.present].slice(-LIMIT), present: h.present, future: [] });

export function undo<T>(h: History<T>): History<T> {
  if (!h.past.length) return h;
  const prev = h.past[h.past.length - 1];
  return { past: h.past.slice(0, -1), present: prev, future: [h.present, ...h.future] };
}

export function redo<T>(h: History<T>): History<T> {
  if (!h.future.length) return h;
  const [next, ...rest] = h.future;
  return { past: [...h.past, h.present], present: next, future: rest };
}
