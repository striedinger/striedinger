import type { BoardPosition, LiveStroke } from "./live-update";
import type { PainterIdentity } from "./painter-identity";

export interface CanvasLabels {
  readonly drawingArea: string;
  readonly loadFailed: string;
  readonly otherPainters: string;
  readonly saveDelayed: string;
  readonly size: string;
  readonly title: string;
  readonly you: string;
}

export interface Peer {
  readonly id: string;
  readonly identity: PainterIdentity;
  readonly position: BoardPosition | null;
  readonly stroke: LiveStroke | null;
}
