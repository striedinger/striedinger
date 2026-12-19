"use client";
import type * as React from "react";

import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useState } from "react";

import type { ItemKind } from "./engine/items";
import type { GridlockLabels } from "./types";

import { iosGlassClassName } from "../../../components/ios/ios-glass";

const itemIcons: Readonly<Record<ItemKind, string>> = {
  pizza: "🍕",
  hubcap: "🛞",
  pigeon: "🐦",
  espresso: "☕",
  triple: "☕",
  taxi: "🚕",
  blackout: "🌑",
  gator: "🐊",
};

const rollingIcons = ["🍕", "🛞", "🐦", "☕", "🚕", "🌑", "🐊"] as const;

interface ItemSlotProps {
  readonly count: number;
  readonly item: ItemKind | null;
  readonly labels: GridlockLabels;
  readonly rolling: boolean;
}

export function ItemSlot({ count, item, labels, rolling }: ItemSlotProps): React.JSX.Element {
  const [rollIndex, setRollIndex] = useState(0);
  const label = item === null ? labels.noItem : labels.items[item];

  useEffect(
    function cycleRollingIcons(): (() => void) | undefined {
      if (!rolling) return undefined;
      const interval = window.setInterval(function advanceIcon() {
        setRollIndex(function nextIndex(index) {
          return (index + 1) % rollingIcons.length;
        });
      }, 70);
      return function stopCycling() {
        window.clearInterval(interval);
      };
    },
    [rolling],
  );

  return (
    <output
      aria-label={`${labels.item}: ${rolling ? "…" : label}`}
      className={cn(
        iosGlassClassName,
        "relative flex size-16 items-center justify-center overflow-hidden rounded-ios-xl text-4xl",
        item === null && !rolling && "scale-90 opacity-60",
      )}
    >
      <span aria-hidden="true" className={rolling ? "scale-90 opacity-80" : undefined}>
        {rolling ? rollingIcons[rollIndex] : item === null ? "" : itemIcons[item]}
      </span>
      {!rolling && count > 1 ? (
        <span className="absolute right-1 bottom-0.5 text-ios-caption1 font-bold text-ios-label tabular-nums">
          ×{count}
        </span>
      ) : null}
    </output>
  );
}
