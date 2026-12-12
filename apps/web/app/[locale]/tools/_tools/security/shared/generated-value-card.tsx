import type * as React from "react";
import type { ReactNode } from "react";

import { RefreshIcon } from "@workspace/icons/refresh-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";

interface GeneratedValueCardProps {
  readonly children?: ReactNode;
  readonly copiedLabel: string;
  readonly copyLabel: string;
  readonly generateLabel: string;
  readonly onGenerate: () => void;
  readonly placeholder: string;
  readonly regenerateLabel: string;
  readonly value: string;
}

export function GeneratedValueCard<Props extends GeneratedValueCardProps>({
  children,
  copiedLabel,
  copyLabel,
  generateLabel,
  onGenerate,
  placeholder,
  regenerateLabel,
  value,
}: Readonly<Props>): React.JSX.Element {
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
