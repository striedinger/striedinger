"use client";
import type * as React from "react";

import { PauseFillIcon } from "@workspace/icons/pause-fill-icon";
import { cn } from "@workspace/ui/lib/utils";

import type { HudState } from "./engine/hud-state";
import type { GridlockLabels } from "./types";

import { iosGlassClassName } from "../../../components/ios/ios-glass";
import { HudBanner } from "./hud-banner";
import { ItemSlot } from "./item-slot";
import { RaceClock } from "./race-clock";

interface RaceHudProps {
  readonly hud: HudState;
  readonly labels: GridlockLabels;
  readonly onPause: () => void;
  readonly readClock: () => number | null;
}

export function RaceHud({ hud, labels, onPause, readClock }: RaceHudProps): React.JSX.Element {
  const racing = hud.phase === "racing" || hud.phase === "countdown";
  const ranked = hud.phase === "racing";
  const networkText =
    hud.mode === "solo"
      ? null
      : hud.networkStatus === "online"
        ? labels.online.replace("{count}", String(hud.onlineCount))
        : hud.networkStatus === "offline"
          ? labels.offline
          : labels.connecting;

  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col pt-safe-plus-3 text-white">
      <div className="flex items-start justify-between gap-3 px-4">
        <div className="flex flex-col gap-1 drop-shadow-md">
          {ranked ? (
            <>
              <span className="sr-only">{labels.position}</span>
              <span className="text-6xl leading-none font-black tracking-tighter italic tabular-nums">
                {hud.position}
                <span className="text-ios-title3 font-bold text-white/70 not-italic">
                  /{hud.racerCount}
                </span>
              </span>
              <span className="text-ios-subheadline font-bold tabular-nums">
                {labels.lap
                  .replace("{lap}", String(hud.lap))
                  .replace("{count}", String(hud.lapCount))}
              </span>
            </>
          ) : null}
          {networkText === null ? null : (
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
          )}
        </div>
        <ItemSlot count={hud.itemCount} item={hud.item} labels={labels} rolling={hud.rolling} />
        <div className="flex items-start gap-3">
          {racing ? <RaceClock label={labels.raceTime} readClock={readClock} /> : null}
          <button
            type="button"
            aria-label={labels.pause}
            onClick={onPause}
            className={cn(
              iosGlassClassName,
              "pointer-events-auto flex size-11 items-center justify-center rounded-full text-ios-label outline-none focus-visible:ring-2 focus-visible:ring-ios-tint active:scale-95",
            )}
          >
            <PauseFillIcon className="size-5" />
          </button>
        </div>
      </div>
      <div className="flex flex-1 items-center justify-center px-4 pb-24">
        {hud.countdown === null ? (
          <HudBanner
            messageId={hud.messageId}
            text={hud.message === null ? null : labels.messages[hud.message]}
          />
        ) : (
          <output
            key={hud.countdown}
            className="block animate-in text-9xl font-black text-white italic drop-shadow-lg duration-300 fade-in zoom-in-150"
          >
            {hud.countdown}
          </output>
        )}
      </div>
      {hud.nextRaceSeconds !== null && hud.phase === "spectating" ? (
        <div
          className={cn(
            iosGlassClassName,
            "mx-auto mb-40 flex flex-col items-center rounded-ios-xl px-5 py-3 text-ios-label",
          )}
        >
          <span className="text-ios-body font-bold tabular-nums">
            {labels.nextRace.replace("{seconds}", String(hud.nextRaceSeconds))}
          </span>
          <span className="text-ios-footnote text-ios-secondary-label">{labels.waiting}</span>
        </div>
      ) : null}
    </div>
  );
}
