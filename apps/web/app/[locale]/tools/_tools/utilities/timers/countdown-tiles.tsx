"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { TimersMessageKey } from "./timers-messages";

import { getDateTimeFormat, getNumberFormat } from "../../../../../../lib/intl-cache";
import { useNow } from "../shared/use-now";
import { splitSpan } from "./timer-math";

interface CountdownTilesProps {
  readonly locale: string;
  readonly messages: ToolMessages<TimersMessageKey>;
  readonly target: number;
}

export function CountdownTiles({
  locale,
  messages,
  target,
}: CountdownTilesProps): React.JSX.Element {
  const now = useNow(1_000);
  const span = now ? target - now : 0;
  const parts = splitSpan(span);
  const hasPassed = now !== 0 && span <= 0;
  const numberFormat = getNumberFormat(locale, { minimumIntegerDigits: 2 });
  const tiles = [
    { label: messages.Days, value: parts.days },
    { label: messages.Hours, value: parts.hours },
    { label: messages.Minutes, value: parts.minutes },
    { label: messages.Seconds, value: parts.seconds },
  ];

  return (
    <section className="flex flex-col gap-3 rounded-ios-xl bg-ios-grouped-cell px-4 py-6">
      <Text className="text-center text-ios-subheadline font-semibold text-ios-secondary-label">
        {hasPassed ? messages["Time since"] : messages["Time left"]}
      </Text>
      <div role="timer" className="grid grid-cols-4 gap-2">
        {tiles.map(function renderTile(tile: { readonly label: string; readonly value: number }) {
          return (
            <div key={tile.label} className="flex flex-col items-center gap-1">
              <Text className="text-ios-large-title font-light text-ios-label tabular-nums">
                {now ? numberFormat.format(tile.value) : "--"}
              </Text>
              <Text className="text-ios-caption1 text-ios-secondary-label">{tile.label}</Text>
            </div>
          );
        })}
      </div>
      <Text className="text-center text-ios-footnote text-ios-secondary-label">
        {getDateTimeFormat(locale, { dateStyle: "full", timeStyle: "short" }).format(target)}
      </Text>
    </section>
  );
}
