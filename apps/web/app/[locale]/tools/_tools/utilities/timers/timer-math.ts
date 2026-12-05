function pad(value: number) {
  return String(value).padStart(2, "0");
}

/** Formats elapsed milliseconds as `mm:ss.cc`, or `h:mm:ss.cc` past an hour. */
export function formatStopwatch(milliseconds: number) {
  const centiseconds = Math.floor(Math.max(0, milliseconds) / 10);
  const hours = Math.floor(centiseconds / 360_000);
  const minutes = Math.floor((centiseconds % 360_000) / 6_000);
  const seconds = Math.floor((centiseconds % 6_000) / 100);
  const fraction = centiseconds % 100;
  const clock = `${pad(minutes)}:${pad(seconds)}.${pad(fraction)}`;
  return hours > 0 ? `${hours}:${clock}` : clock;
}

/** Formats remaining milliseconds as `mm:ss` or `h:mm:ss`, rounding up so 0 shows only at the end. */
export function formatCountdown(milliseconds: number) {
  const totalSeconds = Math.ceil(Math.max(0, milliseconds) / 1_000);
  const hours = Math.floor(totalSeconds / 3_600);
  const minutes = Math.floor((totalSeconds % 3_600) / 60);
  const seconds = totalSeconds % 60;
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`;
}

/** Splits a span into whole days, hours, minutes, and seconds. */
export function splitSpan(milliseconds: number) {
  const totalSeconds = Math.floor(Math.abs(milliseconds) / 1_000);
  return {
    days: Math.floor(totalSeconds / 86_400),
    hours: Math.floor((totalSeconds % 86_400) / 3_600),
    minutes: Math.floor((totalSeconds % 3_600) / 60),
    seconds: totalSeconds % 60,
  };
}

/** The indexes of the fastest and slowest laps, once there are at least two laps. */
export function findLapExtremes(laps: readonly number[]) {
  if (laps.length < 2) return { best: -1, worst: -1 };
  let best = 0;
  let worst = 0;
  for (const [index, lap] of laps.entries()) {
    if (lap < (laps[best] ?? Infinity)) best = index;
    if (lap > (laps[worst] ?? -Infinity)) worst = index;
  }
  return { best, worst };
}

export type PomodoroPhase = "focus" | "shortBreak" | "longBreak";

/** The phase after the current one: a long break after every `roundsBeforeLongBreak` focus sessions. */
export function getNextPomodoroPhase(
  phase: PomodoroPhase,
  completedFocusSessions: number,
  roundsBeforeLongBreak: number,
): PomodoroPhase {
  if (phase !== "focus") return "focus";
  return completedFocusSessions > 0 && completedFocusSessions % roundsBeforeLongBreak === 0
    ? "longBreak"
    : "shortBreak";
}
