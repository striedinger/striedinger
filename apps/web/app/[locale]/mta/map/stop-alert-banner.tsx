"use client";
import type * as React from "react";

import { BellIcon } from "@workspace/icons/bell-icon";
import { CloseIcon } from "@workspace/icons/close-icon";
import { cn } from "@workspace/ui/lib/utils";

import type { SubwayMapLabels } from "./types";
import type { StopAlert } from "./use-stop-alert";

import { formatMinutesAway } from "./departure-time";
import { stationById } from "./subway-map-data";
import { useClockSeconds } from "./use-clock";

interface StopAlertBannerProps {
  readonly alert: StopAlert;
  readonly labels: SubwayMapLabels;
  readonly onCancel: () => void;
}

export function StopAlertBanner<Props extends StopAlertBannerProps>({
  alert,
  labels,
  onCancel,
}: Readonly<Props>): React.JSX.Element {
  const nowSeconds = useClockSeconds();
  const stationName = stationById.get(alert.stationId)?.name ?? "";
  return (
    <div
      className={cn(
        "pointer-events-auto flex max-w-full items-center gap-2.5 self-start rounded-ios-xl py-2 pr-2 pl-3.5 shadow-ios-raised",
        alert.isRinging
          ? "bg-ios-orange text-white motion-safe:animate-pulse"
          : "bg-ios-grouped-cell text-ios-label",
      )}
    >
      <BellIcon className="size-5 shrink-0" />
      <span className="flex min-w-0 flex-col">
        <span
          role={alert.isRinging ? "alert" : undefined}
          className="text-ios-subheadline font-semibold"
        >
          {labels.getOffAt} {stationName}
        </span>
        <span className="text-ios-caption1 tabular-nums opacity-80">
          {formatMinutesAway(alert.arrivalSeconds, nowSeconds, labels)}
          {alert.isRinging ? "" : ` · ${labels.keepOpen}`}
        </span>
      </span>
      <button
        type="button"
        aria-label={labels.cancelAlert}
        className="relative flex size-8 shrink-0 items-center justify-center rounded-full outline-none before:absolute before:-inset-1.5 focus-visible:ring-2 focus-visible:ring-ios-tint/50 active:opacity-50 [&_svg]:size-4.5"
        onClick={onCancel}
      >
        <CloseIcon />
      </button>
    </div>
  );
}
