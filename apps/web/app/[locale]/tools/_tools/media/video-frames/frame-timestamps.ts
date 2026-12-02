/** The most frames one export produces, to bound memory and ZIP size. */
export const maximumExportedFrames = 300;

/** Times every `interval` seconds from the start, stopping before the end of the video. */
export function intervalTimestamps(duration: number, interval: number) {
  if (duration <= 0 || interval <= 0) return [];
  const count = Math.min(maximumExportedFrames, Math.ceil(duration / interval - 1e-9));
  return Array.from({ length: count }, function timeAt(_, index) {
    return Math.min(duration, index * interval);
  });
}

/**
 * `count` times spread evenly across the video, each in the middle of its share, so the first
 * thumbnail is not a black fade-in and the last is not past the final frame.
 */
export function evenlySpacedTimestamps(duration: number, count: number) {
  if (duration <= 0 || count <= 0) return [];
  const clamped = Math.min(maximumExportedFrames, Math.floor(count));
  return Array.from({ length: clamped }, function timeAt(_, index) {
    return ((index + 0.5) / clamped) * duration;
  });
}

/** A frame time for file names and labels, such as `01-02-03.250` or `02:03`. */
export function formatFrameTime(
  seconds: number,
  separator: ":" | "-" = ":",
  withMilliseconds = false,
) {
  const whole = Math.floor(seconds);
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const secs = whole % 60;
  const parts = [minutes, secs].map(function pad(value) {
    return String(value).padStart(2, "0");
  });
  if (hours > 0) parts.unshift(String(hours).padStart(2, "0"));
  const milliseconds = withMilliseconds
    ? `.${String(Math.round((seconds - whole) * 1000) % 1000).padStart(3, "0")}`
    : "";
  return `${parts.join(separator)}${milliseconds}`;
}
