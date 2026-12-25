"use client";
import type * as React from "react";
import type { ReactNode } from "react";

import { CloseIcon } from "@workspace/icons/close-icon";
import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import type { SubwayMapLabels } from "./types";

import { useSheetDrag } from "./use-sheet-drag";

interface PlacePanelProps {
  readonly children: ReactNode;
  readonly contentKey: string;
  readonly labels: SubwayMapLabels;
  readonly onClose: () => void;
}

export function PlacePanel<Props extends PlacePanelProps>({
  children,
  contentKey,
  labels,
  onClose,
}: Readonly<Props>): React.JSX.Element {
  const [isExpanded, setIsExpanded] = useState(false);
  const { dragOffset, startDrag, moveDrag, endDrag, cancelDrag } = useSheetDrag(
    isExpanded,
    setIsExpanded,
    onClose,
  );

  return (
    <aside
      className={cn(
        "pointer-events-auto relative z-10 flex w-full flex-col overflow-hidden rounded-t-ios-2xl bg-ios-grouped-cell shadow-ios-sheet transition-[max-height] duration-300 ease-ios motion-reduce:transition-none sm:fixed sm:inset-y-0 sm:left-0 sm:max-h-none sm:w-102 sm:rounded-none sm:pt-safe-plus-18 sm:shadow-ios-floating",
        isExpanded ? "max-h-[85dvh]" : "max-h-[46dvh]",
        dragOffset !== null && "transition-none",
      )}
      style={
        dragOffset === null
          ? undefined
          : { maxHeight: `calc(${isExpanded ? 85 : 46}dvh - ${dragOffset}px)` }
      }
    >
      <button
        type="button"
        aria-label={isExpanded ? labels.showLess : labels.showMore}
        aria-expanded={isExpanded}
        className="absolute inset-x-0 top-0 z-10 flex h-18 touch-none justify-center pt-2.5 outline-none sm:hidden"
        onPointerDown={startDrag}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={cancelDrag}
        onClick={function toggleWithKeyboard(event: { readonly detail: number }) {
          if (event.detail === 0) setIsExpanded(!isExpanded);
        }}
      >
        <span aria-hidden="true" className="h-1.25 w-9 rounded-full bg-ios-tertiary-label" />
      </button>
      <button
        type="button"
        aria-label={labels.close}
        className="absolute top-6 right-4 z-20 flex size-9 items-center justify-center rounded-full bg-ios-tertiary-fill text-ios-secondary-label outline-none hover:text-ios-label focus-visible:ring-2 focus-visible:ring-ios-tint/50 sm:top-safe-plus-21 [&_svg]:size-4.5"
        onClick={onClose}
      >
        <CloseIcon />
      </button>
      <div
        key={contentKey}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain pt-6 pb-safe-min-4 sm:pt-0"
      >
        {children}
      </div>
    </aside>
  );
}
