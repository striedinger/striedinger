import { useSyncExternalStore } from "react";

export interface PlayheadStore {
  readonly get: () => number;
  readonly set: (time: number) => void;
  readonly subscribe: (listener: () => void) => () => void;
}

export function createPlayheadStore(): PlayheadStore {
  let time = 0;
  const listeners = new Set<() => void>();
  return {
    get() {
      return time;
    },
    set(nextTime) {
      if (nextTime === time) return;
      time = nextTime;
      for (const listener of listeners) listener();
    },
    subscribe(listener) {
      listeners.add(listener);
      return function unsubscribe() {
        listeners.delete(listener);
      };
    },
  };
}

export function usePlayheadTime(store: PlayheadStore) {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}

export function usePlayheadSelection<Selection>(
  store: PlayheadStore,
  select: (time: number) => Selection,
) {
  function getSelection() {
    return select(store.get());
  }
  return useSyncExternalStore(store.subscribe, getSelection, getSelection);
}
