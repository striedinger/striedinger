import { routePointAt, startLineZ } from "./track";

const worldRoundSeconds = 140;
const worldGridSeconds = 6;
const worldRaceEndSeconds = 128;
export const worldLapCount = 2;
export const soloLapCount = 3;
export const countdownSeconds = 3;
export const maximumGridSlots = 14;

type RoundPhase = "grid" | "racing" | "results";

export interface RoundState {
  readonly round: number;
  readonly phase: RoundPhase;
  readonly elapsed: number;
  readonly raceSeconds: number;
  readonly countdown: number | null;
  readonly secondsUntilNextRace: number;
}

export function worldRoundAt(nowMilliseconds: number): RoundState {
  const totalSeconds = nowMilliseconds / 1000;
  const round = Math.floor(totalSeconds / worldRoundSeconds);
  const elapsed = totalSeconds - round * worldRoundSeconds;
  const phase: RoundPhase =
    elapsed < worldGridSeconds ? "grid" : elapsed < worldRaceEndSeconds ? "racing" : "results";
  const untilStart = worldGridSeconds - elapsed;
  return {
    round,
    phase,
    elapsed,
    raceSeconds: Math.max(0, elapsed - worldGridSeconds),
    countdown: untilStart > 0 && untilStart <= countdownSeconds ? Math.ceil(untilStart) : null,
    secondsUntilNextRace:
      untilStart > 0 ? untilStart : worldRoundSeconds - elapsed + worldGridSeconds,
  };
}

export interface GridSlot {
  readonly x: number;
  readonly z: number;
  readonly heading: number;
}

export function gridSlot(index: number): GridSlot {
  const row = Math.floor(index / 2);
  const side = index % 2 === 0 ? -1 : 1;
  const start = routePointAt(0);
  return {
    x: start.x + side * 4.6 + (row % 2) * side * -1.2,
    z: startLineZ + 6 + row * 6.5 + (index % 2) * 3.2,
    heading: Math.atan2(start.directionX, start.directionZ),
  };
}

export function displayLap(progressLap: number, lapCount: number): number {
  return Math.max(1, Math.min(lapCount, progressLap + 1));
}
