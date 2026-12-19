import type { GameMode, GamePhase, ResultRow } from "./hud-state";
import type { ProjectileLaunch } from "./items";
import type { BlastMessage } from "./net-messages";
import type { NetworkStatus } from "./world-network";

export interface ModeFrame {
  readonly phase: GamePhase;
  readonly frozen: boolean;
  readonly countdown: number | null;
  readonly nextRaceSeconds: number | null;
  readonly raceSeconds: number | null;
  readonly lapCount: number;
  readonly results: readonly ResultRow[];
  readonly onlineCount: number;
  readonly networkStatus: NetworkStatus;
  readonly worldSeconds: number;
}

export interface RaceMode {
  readonly mode: GameMode;
  readonly playerId: string;
  update(deltaTime: number, paused: boolean): ModeFrame;
  broadcastLaunch(launch: ProjectileLaunch): void;
  broadcastHit(projectileId: string): void;
  broadcastBlast(blast: BlastMessage): void;
  dispose(): void;
}

export interface ModeEvents {
  readonly countdownTick: (value: number) => void;
  readonly go: () => void;
}
