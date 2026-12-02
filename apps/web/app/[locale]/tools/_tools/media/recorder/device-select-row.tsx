"use client";

import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";

interface DeviceSelectRowProps {
  defaultLabel: string;
  devices: readonly MediaDeviceInfo[];
  label: string;
  onChange: (deviceId: string) => void;
  value: string;
}

/** A picker for a camera or microphone, with the system default first. */
export function DeviceSelectRow({
  defaultLabel,
  devices,
  label,
  onChange,
  value,
}: DeviceSelectRowProps) {
  const options = [
    { label: defaultLabel, value: "" },
    ...devices.map(function toOption(device, index) {
      return { label: device.label || `${label} ${index + 1}`, value: device.deviceId };
    }),
  ];
  return <ToolSelectRow label={label} value={value} options={options} onChange={onChange} />;
}
