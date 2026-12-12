"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";

import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";

interface LabelledSegmentedControlProps<Value extends string> {
  readonly label: string;
  readonly onChange: (value: Value) => void;
  readonly options: readonly { readonly label: string; readonly value: Value }[];
  readonly value: Value;
}

export function LabelledSegmentedControl<Value extends string>({
  label,
  onChange,
  options,
  value,
}: LabelledSegmentedControlProps<Value>): React.JSX.Element {
  return (
    <div className="flex flex-col gap-1">
      <Text as="span" aria-hidden="true" className="text-ios-footnote text-ios-secondary-label">
        {label}
      </Text>
      <IosSegmentedControl label={label} value={value} options={options} onChange={onChange} />
    </div>
  );
}
