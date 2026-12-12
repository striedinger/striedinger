"use client";
import type * as React from "react";

import { useState } from "react";

import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";

interface CodeOutputOption {
  readonly id: string;
  readonly label: string;
  readonly value: string;
}

interface CodeOutputProps {
  readonly copiedLabel: string;
  readonly copyLabel: string;
  readonly formatLabel: string;
  readonly heading: string;
  readonly options: readonly CodeOutputOption[];
  readonly size?: "sm" | "md" | "lg";
}

export function CodeOutput({
  copiedLabel,
  copyLabel,
  formatLabel,
  heading,
  options,
  size = "sm",
}: CodeOutputProps): React.JSX.Element {
  const [selectedId, setSelectedId] = useState(options[0]?.id ?? "");
  const selected =
    options.find(function isSelected(option) {
      return option.id === selectedId;
    }) ?? options[0];
  const value = selected?.value ?? "";

  return (
    <div className="flex flex-col gap-2">
      {options.length > 1 ? (
        <IosSegmentedControl
          label={formatLabel}
          value={selected?.id ?? ""}
          options={options.map(function createOption(option) {
            return { value: option.id, label: option.label };
          })}
          onChange={setSelectedId}
        />
      ) : null}
      <ToolTextPane
        heading={heading}
        value={value}
        monospace
        size={size}
        action={<ToolCopyButton label={copyLabel} copiedLabel={copiedLabel} value={value} />}
      />
    </div>
  );
}
