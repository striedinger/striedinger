import type * as React from "react";

import { Text } from "@workspace/ui/components/text";

import type { SubwayMapLabels } from "./types";
import type { ServiceStatusState } from "./use-service-status";

import { AlertList } from "./alert-list";

interface AlertsDetailsProps {
  readonly labels: SubwayMapLabels;
  readonly serviceStatus: ServiceStatusState;
}

export function AlertsDetails<Props extends AlertsDetailsProps>({
  labels,
  serviceStatus: { status, hasFailed },
}: Readonly<Props>): React.JSX.Element {
  return (
    <div className="flex flex-col">
      <Text as="h2" className="px-6 pt-5 pr-20 pb-2 text-ios-title2 font-normal text-ios-label">
        {labels.serviceAlerts}
      </Text>
      {status?.alerts.length === 0 ? (
        <Text className="px-6 py-3 text-ios-subheadline text-ios-secondary-label">
          {labels.noAlerts}
        </Text>
      ) : null}
      {hasFailed ? (
        <Text role="alert" className="px-6 py-3 text-ios-subheadline text-ios-red">
          {labels.alertsUnavailable}
        </Text>
      ) : null}
      <AlertList alerts={status?.alerts ?? []} labels={labels} />
    </div>
  );
}
