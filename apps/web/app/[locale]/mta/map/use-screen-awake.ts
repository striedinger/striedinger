import { useEffect } from "react";

export function useScreenAwake(isNeeded: boolean): void {
  useEffect(
    function keepScreenAwake(): (() => void) | undefined {
      if (!isNeeded || !("wakeLock" in navigator)) return undefined;
      let isReleased = false;
      let release: (() => Promise<void>) | null = null;

      async function requestLock() {
        if (document.visibilityState !== "visible") return;
        try {
          const lock = await navigator.wakeLock.request("screen");
          release = function releaseLock() {
            return lock.release();
          };
          if (isReleased) await release();
        } catch {
          release = null;
        }
      }

      function handleVisibility() {
        void requestLock();
      }

      handleVisibility();
      document.addEventListener("visibilitychange", handleVisibility);
      return function allowSleep() {
        isReleased = true;
        document.removeEventListener("visibilitychange", handleVisibility);
        void release?.();
      };
    },
    [isNeeded],
  );
}
