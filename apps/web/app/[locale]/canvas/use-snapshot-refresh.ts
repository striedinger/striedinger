import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useRef } from "react";

const minimumAwayMilliseconds = 10_000;

export function useSnapshotRefresh() {
  const router = useRouter();
  const awaySince = useRef<number | null>(null);
  const refreshAfterAbsence = useEffectEvent(function refreshAfterAbsence() {
    const wasAway =
      awaySince.current !== null && Date.now() - awaySince.current >= minimumAwayMilliseconds;
    awaySince.current = null;
    if (wasAway) router.refresh();
  });

  useEffect(function refreshWhenReturning() {
    const absence = awaySince;
    function handleVisibilityChange() {
      if (document.visibilityState === "visible") refreshAfterAbsence();
      else absence.current = Date.now();
    }
    refreshAfterAbsence();
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return function stopWatching() {
      absence.current = Date.now();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);
}
