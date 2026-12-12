import { useSyncExternalStore } from "react";

export interface ClipPositionStore {
  readonly get: () => number | null;
  readonly set: (position: number | null) => void;
  readonly subscribe: (listener: () => void) => () => void;
}

export function createClipPositionStore(): ClipPositionStore {
  let position: number | null = null;
  const listeners = new Set<() => void>();
  return {
    get() {
      return position;
    },
    set(nextPosition) {
      if (nextPosition === position) return;
      position = nextPosition;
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

export function useClipPosition(store: ClipPositionStore) {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}
