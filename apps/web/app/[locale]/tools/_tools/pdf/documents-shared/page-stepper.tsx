"use client";
import type * as React from "react";

import { ChevronLeftIcon } from "@workspace/icons/chevron-left-icon";
import { ChevronRightIcon } from "@workspace/icons/chevron-right-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";

interface PageStepperProps {
  readonly nextLabel: string;
  readonly onChange: (pageIndex: number) => void;
  readonly pageCount: number;
  readonly pageIndex: number;
  readonly previousLabel: string;
  readonly status: string;
}

export function PageStepper({
  nextLabel,
  onChange,
  pageCount,
  pageIndex,
  previousLabel,
  status,
}: PageStepperProps): React.JSX.Element {
  const buttonClassName = cn(iosChipButtonClassName, "size-9 justify-center px-0 [&_svg]:size-4.5");
  return (
    <div className="flex items-center justify-between gap-3">
      <button
        type="button"
        aria-label={previousLabel}
        disabled={pageIndex <= 0}
        className={buttonClassName}
        onClick={function showPrevious() {
          onChange(pageIndex - 1);
        }}
      >
        <ChevronLeftIcon aria-hidden="true" strokeWidth={2.6} />
      </button>
      <Text
        as="span"
        aria-live="polite"
        className="text-ios-subheadline text-ios-secondary-label tabular-nums"
      >
        {status}
      </Text>
      <button
        type="button"
        aria-label={nextLabel}
        disabled={pageIndex >= pageCount - 1}
        className={buttonClassName}
        onClick={function showNext() {
          onChange(pageIndex + 1);
        }}
      >
        <ChevronRightIcon aria-hidden="true" strokeWidth={2.6} />
      </button>
    </div>
  );
}
