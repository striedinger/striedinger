import type { ReactNode } from "react";

import { RefreshIcon } from "@workspace/icons/refresh-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";

interface GeneratedValueCardProps {
  children?: ReactNode;
  copiedLabel: string;
  copyLabel: string;
  generateLabel: string;
  onGenerate: () => void;
  /** Shown before the first value is generated. */
  placeholder: string;
  regenerateLabel: string;
  value: string;
}

/** A freshly generated secret with copy and regenerate actions. Values stay in memory only. */
export function GeneratedValueCard({
  children,
  copiedLabel,
  copyLabel,
  generateLabel,
  onGenerate,
  placeholder,
  regenerateLabel,
  value,
}: GeneratedValueCardProps) {
  return (
    <div className="flex flex-col gap-4 rounded-ios-xl bg-ios-grouped-cell p-5">
      <output
        aria-live="polite"
        className={cn(
          "min-h-16 font-mono text-ios-title3 break-all whitespace-pre-wrap select-all",
          value ? "text-ios-label" : "text-ios-tertiary-label",
        )}
      >
        {value || placeholder}
      </output>
      {children}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className={cn(iosChipButtonClassName, "gap-1.5 [&_svg]:size-4")}
          onClick={onGenerate}
        >
          <RefreshIcon aria-hidden="true" />
          <Text as="span">{value ? regenerateLabel : generateLabel}</Text>
        </button>
        <ToolCopyButton label={copyLabel} copiedLabel={copiedLabel} value={value} />
      </div>
    </div>
  );
}
