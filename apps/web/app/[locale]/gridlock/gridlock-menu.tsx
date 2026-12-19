"use client";
import type * as React from "react";
import type { ChangeEvent } from "react";

import { cn } from "@workspace/ui/lib/utils";

import type { GameMode } from "./engine/hud-state";
import type { GridlockLabels } from "./types";

import { IosAppSwitcherButton } from "../../../components/ios/ios-app-switcher-button";
import { RacerPicker } from "./racer-picker";
import { ToggleRow } from "./toggle-row";

interface GridlockMenuProps {
  readonly help: string;
  readonly labels: GridlockLabels;
  readonly muted: boolean;
  readonly name: string;
  readonly onName: (name: string) => void;
  readonly onRacer: (racerIndex: number) => void;
  readonly onStart: (mode: GameMode) => void;
  readonly onToggleMute: () => void;
  readonly onToggleTilt: (() => void) | null;
  readonly racerIndex: number;
  readonly tilt: boolean;
}

export function GridlockMenu({
  help,
  labels,
  muted,
  name,
  onName,
  onRacer,
  onStart,
  onToggleMute,
  onToggleTilt,
  racerIndex,
  tilt,
}: GridlockMenuProps): React.JSX.Element {
  function changeName<EventType extends ChangeEvent<HTMLInputElement>>(event: Readonly<EventType>) {
    onName(event.currentTarget.value);
  }

  return (
    <div className="absolute inset-0 overflow-y-auto bg-linear-to-b from-black/20 via-black/45 to-black/80 text-white">
      <div className="mx-auto flex min-h-full w-full max-w-lg flex-col gap-6 px-5 pt-safe-plus-4 pb-safe-min-6 landscape:max-lg:grid landscape:max-lg:max-w-4xl landscape:max-lg:grid-cols-2 landscape:max-lg:content-start landscape:max-lg:gap-x-8">
        <div className="flex flex-col gap-6 landscape:max-lg:gap-4">
          <div className="flex items-center justify-between">
            <IosAppSwitcherButton />
          </div>
          <header className="flex flex-col gap-1 drop-shadow-lg">
            <p className="text-5xl leading-none font-black tracking-tighter text-white italic sm:text-6xl landscape:max-lg:text-4xl">
              Gridlock
              <span className="block text-ios-tint">Grand Prix</span>
            </p>
            <p className="text-ios-subheadline font-semibold text-white/80">{labels.tagline}</p>
          </header>
          <div className="flex flex-col gap-3">
            <button
              type="button"
              onClick={function startWorld() {
                onStart("world");
              }}
              className="flex flex-col items-start rounded-ios-xl bg-ios-tint px-5 py-4 text-left text-white shadow-ios-button transition-transform duration-150 outline-none focus-visible:ring-2 focus-visible:ring-white active:scale-[0.98] motion-reduce:transition-none"
            >
              <span className="text-ios-title3 font-black italic">{labels.world}</span>
              <span className="text-ios-footnote text-white/85">{labels.worldHint}</span>
            </button>
            <button
              type="button"
              onClick={function startSolo() {
                onStart("solo");
              }}
              className="flex flex-col items-start rounded-ios-xl bg-white/12 px-5 py-4 text-left text-white transition-transform duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ios-tint active:scale-[0.98] motion-reduce:transition-none"
            >
              <span className="text-ios-title3 font-black italic">{labels.solo}</span>
              <span className="text-ios-footnote text-white/70">{labels.soloHint}</span>
            </button>
          </div>
        </div>
        <div className="flex flex-col gap-6 landscape:max-lg:gap-4 landscape:max-lg:pt-14">
          <label className="flex flex-col gap-2">
            <span className="text-ios-footnote font-semibold tracking-wide text-white/60 uppercase">
              {labels.name}
            </span>
            <input
              value={name}
              onChange={changeName}
              maxLength={16}
              autoComplete="off"
              placeholder={labels.namePlaceholder}
              className="h-11 rounded-ios-md bg-white/10 px-4 text-ios-body text-white outline-none placeholder:text-white/40 focus-visible:ring-2 focus-visible:ring-ios-tint"
            />
          </label>
          <RacerPicker labels={labels} onSelect={onRacer} selected={racerIndex} />
          <div className={cn("grid gap-2", onToggleTilt !== null && "sm:grid-cols-2")}>
            <ToggleRow checked={!muted} label={labels.sound} onToggle={onToggleMute} tone="dark" />
            {onToggleTilt === null ? null : (
              <ToggleRow checked={tilt} label={labels.tilt} onToggle={onToggleTilt} tone="dark" />
            )}
          </div>
          <p className="text-ios-footnote text-white/60">{help}</p>
        </div>
      </div>
    </div>
  );
}
