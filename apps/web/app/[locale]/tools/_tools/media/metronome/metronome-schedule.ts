export const timeSignatures = ["2/4", "3/4", "4/4", "5/4", "6/8", "7/8"] as const;
export type TimeSignature = (typeof timeSignatures)[number];

export const subdivisions = [1, 2, 3, 4] as const;
export type Subdivision = (typeof subdivisions)[number];

export const minimumBpm = 30;
export const maximumBpm = 260;

export type TickKind = "accent" | "secondary" | "beat" | "subdivision";

export interface MetronomeSettings {
  accentFirstBeat: boolean;
  bpm: number;
  subdivision: Subdivision;
  timeSignature: TimeSignature;
}

export interface MetronomeTick {
  /** The beat within the bar, from 0. */
  beat: number;
  kind: TickKind;
  /** The subdivision within the beat, from 0. */
  part: number;
  /** When the tick sounds, in the audio clock's seconds. */
  time: number;
}

/** Where the scheduler will place the next tick. */
export interface SchedulerPosition {
  /** Ticks scheduled so far since the start. */
  index: number;
  time: number;
}

/** The number of beats in a bar. BPM counts the signature's own unit, quarters or eighths. */
function beatsPerBar(timeSignature: TimeSignature) {
  return Number(timeSignature.split("/")[0]);
}

/**
 * The strength of each beat: the downbeat is accented, and compound or odd meters add
 * secondary accents where their groups start, 3 + 3 for 6/8 and 2 + 2 + 3 for 7/8.
 */
export function beatAccents(timeSignature: TimeSignature, accentFirstBeat: boolean): TickKind[] {
  const beats = Array.from({ length: beatsPerBar(timeSignature) }, function normalBeat(): TickKind {
    return "beat";
  });
  if (!accentFirstBeat) return beats;
  beats[0] = "accent";
  const groupStarts = timeSignature === "6/8" ? [3] : timeSignature === "7/8" ? [2, 4] : [];
  for (const start of groupStarts) beats[start] = "secondary";
  return beats;
}

/**
 * Lists every tick from `position` up to (but not including) `until`, and where to continue.
 * Times are multiples of the interval from the first tick rather than repeated sums, so they
 * do not drift. This is the lookahead half of the Web Audio scheduler: a timer calls it often and
 * each tick is then scheduled at its exact time on the audio clock.
 */
export function scheduleTicks(
  settings: MetronomeSettings,
  position: SchedulerPosition,
  until: number,
): { position: SchedulerPosition; ticks: MetronomeTick[] } {
  const interval = 60 / settings.bpm / settings.subdivision;
  const accents = beatAccents(settings.timeSignature, settings.accentFirstBeat);
  const ticksPerBar = accents.length * settings.subdivision;
  const ticks: MetronomeTick[] = [];
  let count = 0;
  let time = position.time;
  while (time < until) {
    const inBar = (position.index + count) % ticksPerBar;
    const beat = Math.floor(inBar / settings.subdivision);
    const part = inBar % settings.subdivision;
    ticks.push({ beat, kind: part === 0 ? (accents[beat] ?? "beat") : "subdivision", part, time });
    count += 1;
    time = position.time + count * interval;
  }
  return { position: { index: position.index + count, time }, ticks };
}

/**
 * The tempo of recent taps, from the average of up to the last four intervals. A pause of
 * more than two seconds starts a new measurement.
 */
export function tapTempo(tapTimes: readonly number[]) {
  let start = tapTimes.length - 1;
  while (
    start > 0 &&
    (tapTimes[start] ?? 0) - (tapTimes[start - 1] ?? 0) <= 2000 &&
    tapTimes.length - start < 5
  ) {
    start -= 1;
  }
  const recent = tapTimes.slice(start);
  if (recent.length < 2) return null;
  const span = (recent.at(-1) ?? 0) - (recent[0] ?? 0);
  if (span <= 0) return null;
  const bpm = (60_000 * (recent.length - 1)) / span;
  return Math.min(maximumBpm, Math.max(minimumBpm, Math.round(bpm)));
}
