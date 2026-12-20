import type * as React from "react";

import { PauseFillIcon } from "@workspace/icons/pause-fill-icon";
import { cn } from "@workspace/ui/lib/utils";

import type { HudState } from "../engine/hud-state";
import type { ReadonlyValue } from "../lib/values";
import type { GridlockLabels } from "./types";

import { HudBanner } from "./hud-banner";
import { ItemSlot } from "./item-slot";
import { LeaderBoard } from "./leader-board";
import { glassClassName } from "./surface-styles";

interface DriveHudProps {
  readonly hud: HudState;
  readonly labels: GridlockLabels;
  readonly onPause: () => void;
  readonly radar: <Canvas extends HTMLCanvasElement>(canvas: ReadonlyValue<Canvas> | null) => void;
}

export function DriveHud({ hud, labels, onPause, radar }: DriveHudProps): React.JSX.Element {
  const networkText =
    hud.networkStatus === "online"
      ? labels.online.replace("{count}", String(hud.onlineCount))
      : hud.networkStatus === "offline"
        ? labels.offline
        : labels.connecting;

  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col pt-safe-plus-3 text-white">
      <div className="flex items-start justify-between gap-3 px-4">
        <div className="flex flex-col gap-2">
          <div className="flex flex-col gap-0.5 drop-shadow-md">
            <span className="text-5xl leading-none font-black tracking-tighter italic tabular-nums">
              {hud.score}
              <span className="ml-1.5 text-ios-subheadline font-bold tracking-normal text-white/75 not-italic">
                {labels.hits}
              </span>
            </span>
            <span className="flex items-center gap-1.5 text-ios-caption1 font-semibold text-white/85">
              <span
                aria-hidden="true"
                className={cn(
                  "size-2 rounded-full",
                  hud.networkStatus === "online"
                    ? "bg-ios-green"
                    : hud.networkStatus === "offline"
                      ? "bg-ios-gray"
                      : "bg-ios-yellow",
                )}
              />
              {networkText}
            </span>
          </div>
          <canvas
            ref={radar}
            aria-hidden="true"
            className="size-24 rounded-full shadow-ios-floating sm:size-32"
          />
        </div>
        <ItemSlot count={hud.itemCount} item={hud.item} labels={labels} rolling={hud.rolling} />
        <div className="flex flex-col items-end gap-3">
          <button
            type="button"
            aria-label={labels.pause}
            onClick={onPause}
            className={cn(
              glassClassName,
              "pointer-events-auto flex size-11 items-center justify-center rounded-full text-ios-label outline-none focus-visible:ring-2 focus-visible:ring-ios-tint active:scale-95",
            )}
          >
            <PauseFillIcon className="size-5" />
          </button>
          <LeaderBoard labels={labels} leaders={hud.leaders} />
        </div>
      </div>
      <div className="flex flex-1 items-center justify-center px-4 pb-24">
        <HudBanner
          messageId={hud.messageId}
          text={hud.message === null ? null : labels.messages[hud.message]}
        />
      </div>
    </div>
  );
}
