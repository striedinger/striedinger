import type * as React from "react";

import { WarningIcon } from "@workspace/icons/warning-icon";
import { Text } from "@workspace/ui/components/text";

import type { StationOutage, SubwayMapLabels } from "./types";

import { getDateTimeFormat } from "../../../../lib/intl-cache";

interface OutageListProps {
  readonly labels: SubwayMapLabels;
  readonly locale: string;
  readonly outages: readonly StationOutage[];
}

export function OutageList<Props extends OutageListProps>({
  labels,
  locale,
  outages,
}: Readonly<Props>): React.JSX.Element | null {
  if (outages.length === 0) return null;
  const dateFormat = getDateTimeFormat(locale, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "UTC",
  });
  return (
    <ul className="m-0 flex list-none flex-col gap-3 border-b border-ios-separator px-6 py-4">
      {outages.map(function renderOutage(outage) {
        return (
          <li key={outage.id} className="flex items-start gap-2.5">
            <WarningIcon className="mt-0.5 size-5 shrink-0 text-ios-orange" />
            <div className="flex min-w-0 flex-col gap-0.5">
              <Text className="text-ios-subheadline font-semibold text-ios-label">
                {outage.kind === "elevator" ? labels.elevatorOut : labels.escalatorOut}
              </Text>
              <Text lang="en" className="text-ios-footnote text-ios-secondary-label">
                {outage.place}
              </Text>
              {outage.returnsAt === null ? null : (
                <Text className="text-ios-footnote text-ios-secondary-label">
                  {labels.expectedBack} {dateFormat.format(new Date(`${outage.returnsAt}Z`))}
                </Text>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
