"use client";
import type * as React from "react";
import type { ReactNode } from "react";

import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useEffectEvent } from "react";

import { isEditableTarget } from "./is-editable-target";
import { centerContent, getFitScale, type PanZoomState } from "./pan-zoom-math";
import { usePanZoom } from "./use-pan-zoom";
import { ZoomControls, type ZoomControlsLabels } from "./zoom-controls";

export type FitMode = "actual" | "fill" | "fit";

interface PanZoomViewportProps {
  readonly canSwipe?: boolean;
  readonly children: ReactNode;
  readonly className?: string;
  readonly content: { readonly height: number; readonly width: number };
  readonly label: string;
  readonly onStateChange: (state: PanZoomState) => void;
  readonly onSwipe?: (direction: -1 | 1) => void;
  readonly controls?: { readonly className?: string; readonly labels: ZoomControlsLabels };
  readonly state: PanZoomState;
  readonly zoomKeys?: boolean;
}

const panZoomLimits = { max: 32, min: 0.02 };

export function PanZoomViewport<Props extends PanZoomViewportProps>({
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
}: Readonly<Props>): React.JSX.Element {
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
    function fitContentToViewport(): (() => void) | undefined {
      const viewport = viewportRef.current;
      if (!viewport || content.width <= 0 || content.height <= 0) return undefined;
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

  const handleZoomKey = useEffectEvent(function handleZoomKey<EventType extends KeyboardEvent>(
    event: Readonly<EventType>,
  ) {
    if (event.metaKey || event.ctrlKey || event.altKey || isEditableTarget(event.target)) return;
    if (event.key === "+" || event.key === "=") zoomBy(1.25);
    else if (event.key === "-" || event.key === "_") zoomBy(1 / 1.25);
    else if (event.key === "0") fitTo("fit");
    else if (event.key === "1") fitTo("actual");
    else return;
    event.preventDefault();
  });

  useEffect(
    function listenToZoomKeys(): (() => void) | undefined {
      if (!zoomKeys) return undefined;
      window.addEventListener("keydown", handleZoomKey);
      return function stopListening() {
        window.removeEventListener("keydown", handleZoomKey);
      };
    },
    [zoomKeys],
  );

  return (
    <>
      <fieldset
        ref={viewportRef}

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
      </fieldset>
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
