import type { HudMessage } from "../engine/hud-state";
import type { ItemKind } from "../engine/items";

export interface GridlockLabels {
  readonly acceleration: string;
  readonly brake: string;
  readonly chooseRacer: string;
  readonly connecting: string;
  readonly drift: string;
  readonly drive: string;
  readonly gas: string;
  readonly driveHint: string;
  readonly handling: string;
  readonly hits: string;
  readonly item: string;
  readonly items: Readonly<Record<ItemKind, string>>;
  readonly keyboardHelp: string;
  readonly leave: string;
  readonly loading: string;
  readonly messages: Readonly<Record<HudMessage, string>>;
  readonly name: string;
  readonly namePlaceholder: string;
  readonly noItem: string;
  readonly offline: string;
  readonly online: string;
  readonly pause: string;
  readonly paused: string;
  readonly resume: string;
  readonly sound: string;
  readonly speed: string;
  readonly tagline: string;
  readonly tilt: string;
  readonly title: string;
  readonly topDrivers: string;
  readonly touchHelp: string;
  readonly unsupported: string;
  readonly weight: string;
  readonly you: string;
}
