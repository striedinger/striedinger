"use client";

import { cn } from "@workspace/ui/lib/utils";

import type { FitMode } from "./pan-zoom-viewport";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";

export interface ZoomControlsLabels {
  actualSize: string;
  fill: string;
  fit: string;
  zoomIn: string;
  zoomOut: string;
}

interface ZoomControlsProps {
  className?: string | undefined;
  labels: ZoomControlsLabels;
  onFitTo: (mode: FitMode) => void;
  onZoomBy: (factor: number) => void;
  scale: number;
}

const zoomStep = 1.25;

/** Zoom out, the current zoom, zoom in, and buttons to fit, fill, or show pixels 1:1. */
export function ZoomControls({ className, labels, onFitTo, onZoomBy, scale }: ZoomControlsProps) {
  const fitButtons: readonly { label: string; mode: FitMode }[] = [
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
