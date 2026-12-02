import type { ReactNode } from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";

import { hasContent } from "../../../../../../components/ios/has-content";

interface ResultHeroProps {
  /** A short line under the value, such as the formula that produced it. */
  detail?: ReactNode;
  /** Shows the value as an error message instead of a number. */
  isError?: boolean;
  label: string;
  value: string;
}

/** The headline result of a calculator, announced politely as it changes. */
export function ResultHero({ detail, isError = false, label, value }: ResultHeroProps) {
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
