import type { ItemKind } from "./items";
import type { QualityLevel } from "./render-pipeline";
import type { NetworkStatus } from "./world-network";

type GamePhase = "loading" | "menu" | "driving";

export type HudMessage = "go" | "gator" | "blackout" | "trick" | "hit" | "wreck";

export interface LeaderRow {
  readonly id: string;
  readonly name: string;
  readonly score: number;
  readonly isPlayer: boolean;
}

export interface HudState {
  readonly phase: GamePhase;
  readonly item: ItemKind | null;
  readonly itemCount: number;
  readonly rolling: boolean;
  readonly message: HudMessage | null;
  readonly messageId: number;
  readonly onlineCount: number;
  readonly networkStatus: NetworkStatus;
  readonly score: number;
  readonly leaders: readonly LeaderRow[];
  readonly chargeTier: number;
  readonly boosting: boolean;
  readonly quality: QualityLevel;
}

export const initialHudState: HudState = {
  phase: "loading",
  item: null,
  itemCount: 0,
  rolling: false,
  message: null,
  messageId: 0,
  onlineCount: 0,
  networkStatus: "offline",
  score: 0,
  leaders: [],
  chargeTier: 0,
  boosting: false,
  quality: "high",
};
