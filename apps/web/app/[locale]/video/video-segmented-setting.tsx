"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";

import { IosSegmentedControl } from "../../../components/ios/ios-segmented-control";

interface VideoSegmentedSettingProps<Value extends string> {
  readonly label: string;
  readonly onChange: (value: Value) => void;
  readonly options: readonly { readonly label: string; readonly value: Value }[];
  readonly value: Value;
}

export function VideoSegmentedSetting<Value extends string>({
  label,
  onChange,
  options,
  value,
}: VideoSegmentedSettingProps<Value>): React.JSX.Element {
  return (
    <div className="flex flex-col gap-2">
      <Text className="px-4 text-ios-subheadline font-semibold text-ios-secondary-label">
        {label}
      </Text>
      <IosSegmentedControl label={label} options={options} value={value} onChange={onChange} />
    </div>
  );
}
