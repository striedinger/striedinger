"use client";

import type { ReactNode } from "react";

import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useEffectEvent } from "react";

import { isEditableTarget } from "./is-editable-target";
import { centerContent, getFitScale, type PanZoomState } from "./pan-zoom-math";
import { usePanZoom } from "./use-pan-zoom";
import { ZoomControls, type ZoomControlsLabels } from "./zoom-controls";

export type FitMode = "actual" | "fill" | "fit";

interface PanZoomViewportProps {
  canSwipe?: boolean;
  children: ReactNode;
  className?: string;
  /** The content's unscaled size; the content refits whenever it changes. */
  content: { height: number; width: number };
  label: string;
  onStateChange: (state: PanZoomState) => void;
  onSwipe?: (direction: -1 | 1) => void;
  /** Shows zoom controls after the viewport; only one of several synced viewports should. */
  controls?: { className?: string; labels: ZoomControlsLabels };
  state: PanZoomState;
  /** Zooms with + and −, fits with 0, and shows pixels 1:1 with 1. */
  zoomKeys?: boolean;
}

const panZoomLimits = { max: 32, min: 0.02 };

/**
 * A clipped viewport whose content can be dragged, wheel-zoomed, and pinched, refitting whenever
 * the content or the viewport changes size. Several viewports
 * that share `state` move together, such as two images compared side by side.
 */
export function PanZoomViewport({
  canSwipe = false,
  children,
  className,
  content,
  label,
  onStateChange,
  onSwipe,
  controls,
  state,
  zoomKeys = false,
}: PanZoomViewportProps) {
  const { handlers, viewportRef, zoomBy } = usePanZoom({
    canSwipe,
    content,
    limits: panZoomLimits,
    onChange: onStateChange,
    ...(onSwipe ? { onSwipe } : {}),
    state,
  });

  function fitTo(mode: FitMode) {
    const rect = viewportRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return;
    const viewport = { width: rect.width, height: rect.height };
    onStateChange(centerContent(content, viewport, getFitScale(content, viewport, mode)));
  }

  const refit = useEffectEvent(function refit() {
    fitTo("fit");
  });

  useEffect(
    function fitContentToViewport() {
      const viewport = viewportRef.current;
      if (!viewport || content.width <= 0 || content.height <= 0) return;
      const observer = new ResizeObserver(function refitOnResize() {
        refit();
      });
      observer.observe(viewport);
      return function stopObserving() {
        observer.disconnect();
      };
    },
    [content.width, content.height, viewportRef],
  );

  const handleZoomKey = useEffectEvent(function handleZoomKey(event: KeyboardEvent) {
    if (event.metaKey || event.ctrlKey || event.altKey || isEditableTarget(event.target)) return;
    if (event.key === "+" || event.key === "=") zoomBy(1.25);
    else if (event.key === "-" || event.key === "_") zoomBy(1 / 1.25);
    else if (event.key === "0") fitTo("fit");
    else if (event.key === "1") fitTo("actual");
    else return;
    event.preventDefault();
  });

  useEffect(
    function listenToZoomKeys() {
      if (!zoomKeys) return;
      window.addEventListener("keydown", handleZoomKey);
      return function stopListening() {
        window.removeEventListener("keydown", handleZoomKey);
      };
    },
    [zoomKeys],
  );

  return (
    <>
      <div
        ref={viewportRef}
        role="group"
        aria-label={label}
        className={cn(
          "relative cursor-grab touch-none overflow-hidden select-none active:cursor-grabbing",
          className,
        )}
        {...handlers}
      >
        <div
          className="absolute top-0 left-0 origin-top-left"
          style={{
            height: content.height,
            transform: `translate(${state.x}px, ${state.y}px) scale(${state.scale})`,
            width: content.width,
          }}
        >
          {children}
        </div>
      </div>
      {controls ? (
        <ZoomControls
          className={controls.className}
          labels={controls.labels}
          scale={state.scale}
          onFitTo={fitTo}
          onZoomBy={zoomBy}
        />
      ) : null}
    </>
  );
}
