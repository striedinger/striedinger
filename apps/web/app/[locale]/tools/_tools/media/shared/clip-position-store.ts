import { useSyncExternalStore } from "react";

/**
 * A playhead position in seconds, or `null` while stopped, kept outside React state. Playback
 * moves it every animation frame, so only the playhead line subscribes instead of the whole
 * editor re-rendering.
 */
export interface ClipPositionStore {
  get: () => number | null;
  set: (position: number | null) => void;
  subscribe: (listener: () => void) => () => void;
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
