import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";

export type IosValueStatus = "positive" | "negative" | "warning";

interface IosValueRowProps {
  readonly label: string;
  readonly monospaceLabel?: boolean;
  readonly monospaceValue?: boolean;
  readonly status?: IosValueStatus | undefined;
  readonly value: string;
}

const statusClassNames: Readonly<Record<IosValueStatus, string>> = {
  negative: "bg-ios-red",
  positive: "bg-ios-green",
  warning: "bg-ios-orange",
};

const inlineCharacterLimit = 32;

export function IosValueRow({
  label,
  monospaceLabel = false,
  monospaceValue = false,
  status,
  value,
}: IosValueRowProps): React.JSX.Element {
  const isStacked = value.includes("\n") || label.length + value.length > inlineCharacterLimit;

  return (
    <li
      className={cn(
        "relative flex min-h-11 px-4 py-2.75 not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-4 not-last:after:h-px not-last:after:scale-y-50 not-last:after:bg-ios-separator",
        isStacked ? "flex-col gap-0.5" : "items-center justify-between gap-4",
      )}
    >
      <Text
        as="span"
        family={monospaceLabel ? "mono" : undefined}
        className={cn(
          "min-w-0 wrap-anywhere text-ios-label",
          monospaceLabel ? "text-ios-subheadline leading-[22px]" : "text-ios-body",
        )}
      >
        {label}
      </Text>
      <Text
        as="span"
        family={monospaceValue ? "mono" : undefined}
        className={cn(
          "min-w-0 wrap-anywhere text-ios-secondary-label tabular-nums",
          isStacked ? "text-ios-subheadline whitespace-pre-wrap" : "text-right text-ios-body",
        )}
      >
        {status ? (
          <span
            aria-hidden="true"
            className={cn(
              "mr-2 inline-block size-2 rounded-full align-[0.1em]",
              statusClassNames[status],
            )}
          />
        ) : null}
        {value}
      </Text>
    </li>
  );
}
