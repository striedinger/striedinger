"use client";
import type * as React from "react";

import { cn } from "@workspace/ui/lib/utils";

import type { GridlockLabels } from "./types";

import { racers } from "./engine/characters";
import { StatBar } from "./stat-bar";

interface RacerPickerProps {
  readonly labels: GridlockLabels;
  readonly onSelect: (racerIndex: number) => void;
  readonly selected: number;
}

function toHex(color: number): string {
  return `#${color.toString(16).padStart(6, "0")}`;
}

export function RacerPicker({ labels, onSelect, selected }: RacerPickerProps): React.JSX.Element {
  const racer = racers[selected] ?? racers[0];
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-2 text-ios-footnote font-semibold tracking-wide text-white/60 uppercase">
        {labels.chooseRacer}
      </legend>
      <div className="grid grid-cols-4 gap-2">
        {racers.map(function renderRacer(option, index) {
          const active = index === selected;
          return (
            <button
              key={option.name}
              type="button"
              aria-pressed={active}
              onClick={function selectRacer() {
                onSelect(index);
              }}
              className={cn(
                "flex flex-col items-center gap-1.5 rounded-ios-md px-1 py-2 text-ios-caption1 font-semibold text-white transition-[background-color,transform] duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ios-tint active:scale-95 motion-reduce:transition-none",
                active ? "bg-white/20 ring-2 ring-ios-tint" : "bg-white/8 hover:bg-white/14",
              )}
            >
              <span
                aria-hidden="true"
                className="size-8 rounded-full shadow-ios-highlight"
                style={{
                  background: `linear-gradient(135deg, ${toHex(option.bodyColor)} 55%, ${toHex(option.trimColor)} 55%)`,
                }}
              />
              <span className="w-full truncate text-center">{option.name}</span>
            </button>
          );
        })}
      </div>
      {racer === undefined ? null : (
        <div className="flex flex-col gap-1.5" aria-live="polite">
          <StatBar label={labels.speed} value={(racer.topSpeed - 0.92) / 0.15} />
          <StatBar label={labels.acceleration} value={(racer.acceleration - 0.88) / 0.24} />
          <StatBar label={labels.handling} value={(racer.handling - 0.9) / 0.24} />
          <StatBar label={labels.weight} value={(racer.weight - 0.7) / 0.6} />
        </div>
      )}
    </fieldset>
  );
}
