import type * as React from "react";
import type { ReactNode } from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";

import { hasContent } from "../../../../../../components/ios/has-content";

interface ResultHeroProps {
  readonly detail?: ReactNode;
  readonly isError?: boolean;
  readonly label: string;
  readonly value: string;
}

export function ResultHero<Props extends ResultHeroProps>({
  detail,
  isError = false,
  label,
  value,
}: Readonly<Props>): React.JSX.Element {
  return (
    <section
      aria-live="polite"
      className="flex flex-col gap-1 rounded-ios-xl bg-ios-grouped-cell px-5 py-4"
    >
      <Text as="h2" className="text-ios-subheadline font-semibold text-ios-secondary-label">
        {label}
      </Text>
      <Text
        as="p"
        className={cn(
          "wrap-anywhere tabular-nums",
          isError ? "text-ios-body text-ios-red" : "text-ios-title1 font-bold text-ios-label",
        )}
      >
        {value}
      </Text>
      {hasContent(detail) ? (
        <Text as="p" className="text-ios-footnote wrap-anywhere text-ios-secondary-label">
          {detail}
        </Text>
      ) : null}
    </section>
  );
}
