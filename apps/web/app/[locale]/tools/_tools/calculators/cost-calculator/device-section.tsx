"use client";
import type * as React from "react";

import { cn } from "@workspace/ui/lib/utils";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ElectricDevice } from "./cost";
import type { CostCalculatorMessageKey } from "./cost-calculator-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { toolRowClassName } from "../../../../../../components/tools/tool-row-styles";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { RemoveButton } from "../shared/remove-button";

export interface DeviceItem extends ElectricDevice {
  readonly id: number;
  readonly name: string;
}

interface DeviceSectionProps {
  readonly device: DeviceItem;
  readonly heading: string;
  readonly messages: ToolMessages<CostCalculatorMessageKey>;
  readonly onChange: (device: DeviceItem) => void;
  readonly onRemove?: (() => void) | undefined;
}

export function DeviceSection({
  device,
  heading,
  messages,
  onChange,
  onRemove,
}: DeviceSectionProps): React.JSX.Element {
  return (
    <IosListSection className="px-0" header={heading}>
      <ToolTextInputRow
        label={messages.Name}
        value={device.name}
        placeholder={heading}
        onChange={function updateName(name) {
          onChange({ ...device, name });
        }}
      />
      <ToolNumberRow
        label={messages.Power}
        value={device.watts}
        min={0}
        unit="W"
        onChange={function updateWatts(watts) {
          onChange({ ...device, watts });
        }}
      />
      <ToolNumberRow
        label={messages["Hours per day"]}
        value={device.hoursPerDay}
        min={0}
        max={24}
        unit="h"
        onChange={function updateHours(hoursPerDay) {
          onChange({ ...device, hoursPerDay });
        }}
      />
      <ToolNumberRow
        label={messages["Days per week"]}
        value={device.daysPerWeek}
        min={0}
        max={7}
        step={1}
        onChange={function updateDays(daysPerWeek) {
          onChange({ ...device, daysPerWeek });
        }}
      />
      <ToolNumberRow
        label={messages.Quantity}
        value={device.quantity}
        min={1}
        step={1}
        onChange={function updateQuantity(quantity) {
          onChange({ ...device, quantity });
        }}
      />
      {onRemove ? (
        <li className={cn(toolRowClassName, "justify-end")}>
          <RemoveButton label={`${messages.Remove} ${device.name || heading}`} onClick={onRemove} />
        </li>
      ) : null}
    </IosListSection>
  );
}
