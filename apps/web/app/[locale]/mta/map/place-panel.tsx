"use client";
import type * as React from "react";
import type { ReactNode } from "react";

import { CloseIcon } from "@workspace/icons/close-icon";
import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import type { SubwayMapLabels } from "./types";

interface PlacePanelProps {
  readonly children: ReactNode;
  readonly labels: SubwayMapLabels;
  readonly onClose: () => void;
}

export function PlacePanel<Props extends PlacePanelProps>({
  children,
  labels,
  onClose,
}: Readonly<Props>): React.JSX.Element {
  const [isExpanded, setIsExpanded] = useState(false);

  return (
    <aside
      className={cn(
        "pointer-events-auto relative z-10 flex w-full flex-col overflow-hidden rounded-t-ios-2xl bg-ios-grouped-cell shadow-ios-sheet transition-[max-height] duration-300 ease-ios motion-reduce:transition-none sm:fixed sm:inset-y-0 sm:left-0 sm:max-h-none sm:w-102 sm:rounded-none sm:pt-safe-plus-18 sm:shadow-ios-floating",
        isExpanded ? "max-h-[85dvh]" : "max-h-[46dvh]",
      )}
    >
      <button
        type="button"
        aria-label={isExpanded ? labels.showLess : labels.showMore}
        aria-expanded={isExpanded}
        className="flex h-6 w-full shrink-0 items-center justify-center outline-none sm:hidden"
        onClick={function toggleExpanded() {
          setIsExpanded(!isExpanded);
        }}
      >
        <span aria-hidden="true" className="h-1.25 w-9 rounded-full bg-ios-tertiary-label" />
      </button>
      <button
        type="button"
        aria-label={labels.close}
        className="absolute top-6 right-4 z-10 flex size-9 items-center justify-center rounded-full bg-ios-tertiary-fill text-ios-secondary-label outline-none hover:text-ios-label focus-visible:ring-2 focus-visible:ring-ios-tint/50 sm:top-safe-plus-21 [&_svg]:size-4.5"
        onClick={onClose}
      >
        <CloseIcon />
      </button>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-safe-min-4">
        {children}
      </div>
    </aside>
  );
}
