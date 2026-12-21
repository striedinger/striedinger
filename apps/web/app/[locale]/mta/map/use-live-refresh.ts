import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useTransition } from "react";

const refreshIntervalMilliseconds = 20_000;

export function useLiveRefresh(): boolean {
  const router = useRouter();
  const [isRefreshing, startRefresh] = useTransition();
  const refresh = useEffectEvent(function refreshLiveTrains() {
    startRefresh(function refreshServerData() {
      router.refresh();
    });
  });

  useEffect(function refreshWhileVisible() {
    let intervalId: number | undefined;
    let hiddenAt = 0;
    function startRefreshing() {
      window.clearInterval(intervalId);
      intervalId = window.setInterval(refresh, refreshIntervalMilliseconds);
    }
    function handleVisibilityChange() {
      if (document.visibilityState !== "visible") {
        hiddenAt = Date.now();
        window.clearInterval(intervalId);
        return;
      }
      if (Date.now() - hiddenAt >= refreshIntervalMilliseconds) refresh();
      startRefreshing();
    }
    if (document.visibilityState === "visible") startRefreshing();
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return function stopRefreshing() {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  return isRefreshing;
}
