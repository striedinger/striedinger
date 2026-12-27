import type * as React from "react";

import { ChevronDownIcon } from "@workspace/icons/chevron-down-icon";
import { WarningIcon } from "@workspace/icons/warning-icon";
import { cn } from "@workspace/ui/lib/utils";

import type { ServiceAlert, SubwayMapLabels } from "./types";

import { hasText } from "../../../../lib/values";
import { AlertText } from "./alert-text";

interface AlertListProps {
  readonly alerts: readonly ServiceAlert[];
  readonly labels: SubwayMapLabels;
}

export function AlertList<Props extends AlertListProps>({
  alerts,
  labels,
}: Readonly<Props>): React.JSX.Element | null {
  if (alerts.length === 0) return null;
  return (
    <ul aria-label={labels.serviceAlerts} className="m-0 flex list-none flex-col gap-2 px-4 py-3">
      {alerts.map(function renderAlert(alert) {
        return (
          <li key={alert.id}>
            <details className="group/alert rounded-ios-lg bg-ios-tertiary-fill">
              <summary className="flex cursor-pointer list-none items-start gap-2.5 rounded-ios-lg px-3 py-2.5 outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/50 [&::-webkit-details-marker]:hidden">
                <WarningIcon
                  className={cn(
                    "mt-0.5 size-5 shrink-0",
                    alert.isPlanned ? "text-ios-secondary-label" : "text-ios-orange",
                  )}
                />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  {alert.isPlanned ? (
                    <span className="text-ios-caption1 font-semibold text-ios-secondary-label">
                      {labels.plannedWork}
                    </span>
                  ) : null}
                  <span
                    lang="en"
                    className="line-clamp-3 text-ios-subheadline whitespace-pre-line text-ios-label group-open/alert:line-clamp-none"
                  >
                    <AlertText text={alert.title} />
                  </span>
                </span>
                <ChevronDownIcon className="mt-0.5 size-4.5 shrink-0 text-ios-tertiary-label group-open/alert:rotate-180 motion-safe:transition-transform" />
              </summary>
              {hasText(alert.details) ? (
                <p
                  lang="en"
                  className="px-3 pb-3 pl-10.5 text-ios-footnote whitespace-pre-line text-ios-secondary-label"
                >
                  <AlertText text={alert.details} />
                </p>
              ) : null}
            </details>
          </li>
        );
      })}
    </ul>
  );
}
