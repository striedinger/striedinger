"use client";
import type * as React from "react";

import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";

interface DeviceSelectRowProps {
  readonly defaultLabel: string;
  readonly devices: readonly MediaDeviceInfo[];
  readonly label: string;
  readonly onChange: (deviceId: string) => void;
  readonly value: string;
}

export function DeviceSelectRow({
  defaultLabel,
  devices,
  label,
  onChange,
  value,
}: DeviceSelectRowProps): React.JSX.Element {
  const options = [
    { label: defaultLabel, value: "" },
    ...devices.map(function toOption(device, index) {
      return { label: device.label || `${label} ${index + 1}`, value: device.deviceId };
    }),
  ];
  return <ToolSelectRow label={label} value={value} options={options} onChange={onChange} />;
}
