import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";

interface ChecksumStatusProps {
  readonly matches: boolean;
  readonly text: string;
}

export function ChecksumStatus({ matches, text }: ChecksumStatusProps): React.JSX.Element {
  return (
    <Text
      as="span"
      aria-live="polite"
      aria-atomic="true"
      className={cn(
        "inline-flex items-center gap-1.5 text-ios-footnote font-semibold",
        matches ? "text-ios-green" : "text-ios-red",
      )}
    >
      <span
        aria-hidden="true"
        className={cn("size-2 rounded-full", matches ? "bg-ios-green" : "bg-ios-red")}
      />
      {text}
    </Text>
  );
}
