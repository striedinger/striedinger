"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";

import type { LiveTrainSnapshot, SubwayMapLabels } from "./types";
import type { LiveBusState } from "./use-live-buses";
import type { LiveFerryState } from "./use-live-ferries";

import { getDateTimeFormat } from "../../../../lib/intl-cache";

interface LiveStatusProps {
  readonly labels: SubwayMapLabels;
  readonly locale: string;
  readonly snapshot: LiveTrainSnapshot | null | undefined;
  readonly visibleTrainCount: number;
  readonly busState: LiveBusState;
  readonly ferryState: LiveFerryState;
  readonly isRefreshing: boolean;
  readonly isStale: boolean;
}

export function LiveStatus<Props extends LiveStatusProps>({
  labels,
  locale,
  snapshot,
  visibleTrainCount,
  busState,
  ferryState,
  isRefreshing,
  isStale,
}: Readonly<Props>): React.JSX.Element {
  const isUnavailable = snapshot === null || isStale;
  const message = isUnavailable
    ? labels.liveUnavailable
    : snapshot?.isComplete === false
      ? labels.partialData
      : null;

  const busMessage = {
    off: null,
    far: labels.zoomForBuses,
    loading: null,
    live: `${labels.busesInView}: ${busState.visibleCount}`,
    error: labels.busesUnavailable,
  }[busState.status];

  const ferryMessage = {
    off: null,
    loading: null,
    live: `${labels.ferriesRunning}: ${ferryState.ferries.length}`,
    error: labels.ferriesUnavailable,
  }[ferryState.status];

  return (
    <output
      aria-live="polite"
      className="pointer-events-auto flex max-w-full flex-col gap-0.5 rounded-ios-lg bg-ios-grouped-cell px-4 py-2.5 shadow-ios-raised fade-in motion-safe:animate-in motion-safe:duration-300"
    >
      <div className="flex items-center gap-2">
        <span
          aria-hidden="true"
          className={cn(
            "size-2 shrink-0 rounded-full",
            isUnavailable ? "bg-ios-red" : "bg-ios-green",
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
      {busMessage === null ? null : (
        <Text className="text-ios-caption1 text-ios-secondary-label tabular-nums">
          {busMessage}
        </Text>
      )}
      {ferryMessage === null ? null : (
        <Text className="text-ios-caption1 text-ios-secondary-label tabular-nums">
          {ferryMessage}
        </Text>
      )}
      {message === null ? null : (
        <Text
          className={cn(
            "text-ios-caption1",
            isUnavailable ? "text-ios-red" : "text-ios-secondary-label",
          )}
        >
          {message}
        </Text>
      )}
    </output>
  );
}
