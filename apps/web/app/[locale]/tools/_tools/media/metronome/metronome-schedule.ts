export const timeSignatures = ["2/4", "3/4", "4/4", "5/4", "6/8", "7/8"] as const;
export type TimeSignature = (typeof timeSignatures)[number];

export const subdivisions = [1, 2, 3, 4] as const;
export type Subdivision = (typeof subdivisions)[number];

export const minimumBpm = 30;
export const maximumBpm = 260;

export type TickKind = "accent" | "secondary" | "beat" | "subdivision";

export interface MetronomeSettings {
  readonly accentFirstBeat: boolean;
  readonly bpm: number;
  readonly subdivision: Subdivision;
  readonly timeSignature: TimeSignature;
}

export interface MetronomeTick {
  readonly beat: number;
  readonly kind: TickKind;
  readonly part: number;
  readonly time: number;
}

export interface SchedulerPosition {
  readonly index: number;
  readonly time: number;
}

function beatsPerBar(timeSignature: TimeSignature) {
  return Number(timeSignature.split("/")[0]);
}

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

export function scheduleTicks(
  settings: MetronomeSettings,
  position: SchedulerPosition,
  until: number,
): { readonly position: SchedulerPosition; readonly ticks: readonly MetronomeTick[] } {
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
