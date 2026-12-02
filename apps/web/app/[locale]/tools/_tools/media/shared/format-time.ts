/** Formats seconds as `m:ss.t`, or `h:mm:ss` past an hour, for timelines and durations. */
export function formatTime(seconds: number, showTenths = true) {
  const safe = Number.isFinite(seconds) ? Math.max(0, seconds) : 0;
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const wholeSeconds = Math.floor(safe % 60);
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(wholeSeconds).padStart(2, "0")}`;
  }
  const base = `${minutes}:${String(wholeSeconds).padStart(2, "0")}`;
  return showTenths ? `${base}.${Math.floor((safe * 10) % 10)}` : base;
}
