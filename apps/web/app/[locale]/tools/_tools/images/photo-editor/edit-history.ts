/** An undo stack. Changes sharing a key with the previous one, such as one drag, merge into it. */
interface EditHistory<Value> {
  future: readonly Value[];
  lastKey: string | null;
  past: readonly Value[];
  present: Value;
}

const historyLimit = 100;

export function createHistory<Value>(present: Value): EditHistory<Value> {
  return { future: [], lastKey: null, past: [], present };
}

/** Records a change. A `key` equal to the last change's replaces it instead of adding a step. */
export function recordChange<Value>(
  history: EditHistory<Value>,
  next: Value,
  key: string | null = null,
): EditHistory<Value> {
  if (key !== null && key === history.lastKey) {
    return { ...history, future: [], present: next };
  }
  return {
    future: [],
    lastKey: key,
    past: [...history.past, history.present].slice(-historyLimit),
    present: next,
  };
}

export function undo<Value>(history: EditHistory<Value>): EditHistory<Value> {
  const previous = history.past.at(-1);
  if (previous === undefined) return history;
  return {
    future: [history.present, ...history.future],
    lastKey: null,
    past: history.past.slice(0, -1),
    present: previous,
  };
}

export function redo<Value>(history: EditHistory<Value>): EditHistory<Value> {
  const [next, ...future] = history.future;
  if (next === undefined) return history;
  return {
    future,
    lastKey: null,
    past: [...history.past, history.present],
    present: next,
  };
}
