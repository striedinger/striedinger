"use client";
import type * as React from "react";

import { cn } from "@workspace/ui/lib/utils";

import type { FitMode } from "./pan-zoom-viewport";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";

export interface ZoomControlsLabels {
  readonly actualSize: string;
  readonly fill: string;
  readonly fit: string;
  readonly zoomIn: string;
  readonly zoomOut: string;
}

interface ZoomControlsProps {
  readonly className?: string | undefined;
  readonly labels: ZoomControlsLabels;
  readonly onFitTo: (mode: FitMode) => void;
  readonly onZoomBy: (factor: number) => void;
  readonly scale: number;
}

const zoomStep = 1.25;

export function ZoomControls({
  className,
  labels,
  onFitTo,
  onZoomBy,
  scale,
}: ZoomControlsProps): React.JSX.Element {
  const fitButtons: readonly { readonly label: string; readonly mode: FitMode }[] = [
    { label: labels.fit, mode: "fit" },
    { label: labels.fill, mode: "fill" },
    { label: "1:1", mode: "actual" },
  ];

  return (
    <div className={cn("flex flex-wrap items-center justify-center gap-2", className)}>
      <button
        type="button"
        aria-label={labels.zoomOut}
        className={cn(iosChipButtonClassName, "w-9 justify-center px-0 text-ios-body")}
        onClick={function zoomOut() {
          onZoomBy(1 / zoomStep);
        }}
      >
        −
      </button>
      <span
        aria-live="polite"
        className="min-w-14 text-center text-ios-footnote text-ios-secondary-label tabular-nums"
      >
        {`${Math.round(scale * 100)}%`}
      </span>
      <button
        type="button"
        aria-label={labels.zoomIn}
        className={cn(iosChipButtonClassName, "w-9 justify-center px-0 text-ios-body")}
        onClick={function zoomIn() {
          onZoomBy(zoomStep);
        }}
      >
        +
      </button>
      {fitButtons.map(function renderFitButton(button) {
        return (
          <button
            key={button.mode}
            type="button"
            aria-label={button.mode === "actual" ? labels.actualSize : undefined}
            className={iosChipButtonClassName}
            onClick={function fit() {
              onFitTo(button.mode);
            }}
          >
            {button.label}
          </button>
        );
      })}
    </div>
  );
}
