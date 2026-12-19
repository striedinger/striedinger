import type { ItemKind } from "./items";
import type { QualityLevel } from "./render-pipeline";
import type { NetworkStatus } from "./world-network";

export type GameMode = "solo" | "world";

export type GamePhase = "loading" | "menu" | "countdown" | "racing" | "spectating" | "results";

export type HudMessage =
  | "go"
  | "lap"
  | "final-lap"
  | "wrong-way"
  | "gator"
  | "finish"
  | "blackout"
  | "trick";

export interface ResultRow {
  readonly id: string;
  readonly name: string;
  readonly racerIndex: number;
  readonly place: number;
  readonly time: number | null;
  readonly isPlayer: boolean;
}

export interface HudState {
  readonly phase: GamePhase;
  readonly mode: GameMode;
  readonly position: number;
  readonly racerCount: number;
  readonly lap: number;
  readonly lapCount: number;
  readonly item: ItemKind | null;
  readonly itemCount: number;
  readonly rolling: boolean;
  readonly message: HudMessage | null;
  readonly messageId: number;
  readonly countdown: number | null;
  readonly nextRaceSeconds: number | null;
  readonly onlineCount: number;
  readonly networkStatus: NetworkStatus;
  readonly results: readonly ResultRow[];
  readonly chargeTier: number;
  readonly boosting: boolean;
  readonly quality: QualityLevel;
}

export const initialHudState: HudState = {
  phase: "loading",
  mode: "world",
  position: 1,
  racerCount: 1,
  lap: 1,
  lapCount: 3,
  item: null,
  itemCount: 0,
  rolling: false,
  message: null,
  messageId: 0,
  countdown: null,
  nextRaceSeconds: null,
  onlineCount: 0,
  networkStatus: "offline",
  results: [],
  chargeTier: 0,
  boosting: false,
  quality: "high",
};
