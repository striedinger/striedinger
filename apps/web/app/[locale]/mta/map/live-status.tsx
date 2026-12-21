"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";

import type { LiveTrainSnapshot, SubwayMapLabels } from "./types";

import { getDateTimeFormat } from "../../../../lib/intl-cache";

interface LiveStatusProps {
  readonly labels: SubwayMapLabels;
  readonly locale: string;
  readonly snapshot: LiveTrainSnapshot | null | undefined;
  readonly visibleTrainCount: number;
  readonly isRefreshing: boolean;
}

export function LiveStatus<Props extends LiveStatusProps>({
  labels,
  locale,
  snapshot,
  visibleTrainCount,
  isRefreshing,
}: Readonly<Props>): React.JSX.Element {
  const message =
    snapshot === null
      ? labels.liveUnavailable
      : snapshot?.isComplete === false
        ? labels.partialData
        : null;

  return (
    <output
      aria-live="polite"
      className="pointer-events-auto flex max-w-full flex-col gap-0.5 rounded-ios-lg bg-ios-grouped-cell px-4 py-2.5 shadow-ios-raised"
    >
      <div className="flex items-center gap-2">
        <span
          aria-hidden="true"
          className={cn(
            "size-2 shrink-0 rounded-full",
            snapshot === null ? "bg-ios-red" : "bg-ios-green",
            (snapshot === undefined || isRefreshing) && "motion-safe:animate-pulse",
          )}
        />
        <Text className="text-ios-footnote font-semibold text-ios-label tabular-nums">
          {snapshot ? `${visibleTrainCount} ${labels.trainsRunning}` : labels.live}
        </Text>
        {snapshot ? (
          <Text className="text-ios-footnote text-ios-secondary-label tabular-nums">
            · {labels.updated}{" "}
            {getDateTimeFormat(locale, {
              hour: "numeric",
              minute: "2-digit",
              timeZone: "America/New_York",
            }).format(new Date(snapshot.updatedAt * 1_000))}
          </Text>
        ) : null}
      </div>
      {message === null ? null : (
        <Text
          className={cn(
            "text-ios-caption1",
            snapshot === null ? "text-ios-red" : "text-ios-secondary-label",
          )}
        >
          {message}
        </Text>
      )}
    </output>
  );
}
