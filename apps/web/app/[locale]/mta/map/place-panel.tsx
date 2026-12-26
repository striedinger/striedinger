"use client";
import type * as React from "react";
import type { ReactNode } from "react";

import { CloseIcon } from "@workspace/icons/close-icon";

import type { SubwayMapLabels } from "./types";

import { useSheet } from "./use-sheet";

interface PlacePanelProps {
  readonly actions: ReactNode;
  readonly children: ReactNode;
  readonly contentKey: string;
  readonly controls: HTMLElement | null;
  readonly isOpen: boolean;
  readonly labels: SubwayMapLabels;
  readonly onClose: () => void;
  readonly onHidden: () => void;
}

export function PlacePanel<Props extends PlacePanelProps>({
  actions,
  children,
  contentKey,
  controls,
  isOpen,
  labels,
  onClose,
  onHidden,
}: Readonly<Props>): React.JSX.Element {
  const { setSheet, setScroller, isExpanded, toggle } = useSheet(
    controls,
    contentKey,
    isOpen,
    onClose,
    onHidden,
  );

  return (
    <aside
      ref={setSheet}
      data-expanded={isExpanded || undefined}
      className="pointer-events-auto absolute inset-x-0 bottom-0 z-10 flex h-[calc(100dvh-env(safe-area-inset-top)-4.75rem)] [transform:translateY(100%)] flex-col rounded-t-ios-2xl bg-ios-grouped-cell shadow-ios-sheet will-change-transform after:absolute after:inset-x-0 after:top-full after:h-24 after:bg-ios-grouped-cell sm:fixed sm:inset-y-0 sm:right-auto sm:left-0 sm:h-auto sm:w-102 sm:[transform:translateX(-100%)] sm:rounded-none sm:pt-safe-plus-18 sm:shadow-ios-floating sm:after:hidden"
    >
      <button
        type="button"
        aria-label={isExpanded ? labels.showLess : labels.showMore}
        aria-expanded={isExpanded}
        className="absolute inset-x-0 top-0 z-10 flex h-7 justify-center pt-2 outline-none sm:hidden focus-visible:[&_span]:bg-ios-tint"
        onClick={toggle}
      >
        <span aria-hidden="true" className="h-1.25 w-9 rounded-full bg-ios-tertiary-label" />
      </button>
      <button
        type="button"
        aria-label={labels.close}
        className="absolute top-6 right-4 z-20 flex size-9 items-center justify-center rounded-full bg-ios-tertiary-fill text-ios-secondary-label outline-none before:absolute before:-inset-1 hover:text-ios-label focus-visible:ring-2 focus-visible:ring-ios-tint/50 active:scale-90 active:opacity-60 motion-safe:transition-[transform,opacity] motion-safe:duration-150 sm:top-safe-plus-21 [&_svg]:size-4.5"
        onClick={onClose}
      >
        <CloseIcon />
      </button>
      {actions}
      <div
        ref={setScroller}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain pt-4 pb-safe-min-4 sm:pt-0"
      >
        <div key={contentKey} className="fade-in motion-safe:animate-in motion-safe:duration-200">
          {children}
        </div>
      </div>
    </aside>
  );
}
