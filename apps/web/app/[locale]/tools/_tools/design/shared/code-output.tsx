"use client";

import { useState } from "react";

import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";

interface CodeOutputOption {
  id: string;
  label: string;
  value: string;
}

interface CodeOutputProps {
  copiedLabel: string;
  copyLabel: string;
  formatLabel: string;
  heading: string;
  /** One code variant per format, such as CSS and Tailwind; a picker appears for more than one. */
  options: readonly CodeOutputOption[];
  size?: "sm" | "md" | "lg";
}

/** Generated code in a read-only pane with a copy button and a format picker. */
export function CodeOutput({
  copiedLabel,
  copyLabel,
  formatLabel,
  heading,
  options,
  size = "sm",
}: CodeOutputProps) {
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
