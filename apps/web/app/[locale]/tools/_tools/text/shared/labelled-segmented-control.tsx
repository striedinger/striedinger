"use client";

import { Text } from "@workspace/ui/components/text";

import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";

interface LabelledSegmentedControlProps<Value extends string> {
  label: string;
  onChange: (value: Value) => void;
  options: readonly { label: string; value: Value }[];
  value: Value;
}

/** A segmented control with a visible caption, for option groups inside a list cell. */
export function LabelledSegmentedControl<Value extends string>({
  label,
  onChange,
  options,
  value,
}: LabelledSegmentedControlProps<Value>) {
  return (
    <div className="flex flex-col gap-1">
      <Text as="span" aria-hidden="true" className="text-ios-footnote text-ios-secondary-label">
        {label}
      </Text>
      <IosSegmentedControl label={label} value={value} options={options} onChange={onChange} />
    </div>
  );
}
