"use client";

import { useEffect, useState } from "react";

import type { PanZoomState } from "../batch-shared/pan-zoom-math";
import type { CompareMode, PreparedPair } from "./compare-mode";

import { CanvasLayer } from "../batch-shared/canvas-layer";
import { PanZoomViewport } from "../batch-shared/pan-zoom-viewport";
import { CompareBadge } from "./compare-badge";
import { CompareDivider } from "./compare-divider";

interface CompareStageLabels {
  actualSize: string;
  divider: string;
  fill: string;
  first: string;
  fit: string;
  second: string;
  viewport: string;
  zoomIn: string;
  zoomOut: string;
}

interface CompareStageProps {
  blinkInterval: number;
  diff: ImageData | null;
  labels: CompareStageLabels;
  mode: CompareMode;
  onDividerChange: (position: number) => void;
  onViewChange: (state: PanZoomState) => void;
  /** From 0 to 100, the opacity of the second image in overlay mode. */
  opacity: number;
  pair: PreparedPair;
  position: number;
  view: PanZoomState;
}

const viewportClassName = "h-[min(65vh,36rem)] rounded-ios-xl bg-ios-grouped-cell";

/** Shows the two images in the chosen comparison mode, with synced zooming and panning. */
export function CompareStage({
  blinkInterval,
  diff,
  labels,
  mode,
  onDividerChange,
  onViewChange,
  opacity,
  pair,
  position,
  view,
}: CompareStageProps) {
  const [showsSecond, setShowsSecond] = useState(false);
  const content = { width: pair.width, height: pair.height };
  const pixelated = view.scale >= 2;
  const zoomLabels = {
    actualSize: labels.actualSize,
    fill: labels.fill,
    fit: labels.fit,
    zoomIn: labels.zoomIn,
    zoomOut: labels.zoomOut,
  };

  useEffect(
    function blink() {
      if (mode !== "blink") return;
      const intervalId = window.setInterval(function toggleImage() {
        setShowsSecond(function toggle(current) {
          return !current;
        });
      }, blinkInterval);
      return function stopBlinking() {
        window.clearInterval(intervalId);
      };
    },
    [blinkInterval, mode],
  );

  if (mode === "side-by-side") {
    return (
      <div className="grid grid-cols-2 gap-3">
        <PanZoomViewport
          className={viewportClassName}
          content={content}
          label={labels.first}
          state={view}
          onStateChange={onViewChange}
          controls={{ className: "col-span-2 row-start-2", labels: zoomLabels }}
        >
          <CanvasLayer source={pair.first} label={labels.first} pixelated={pixelated} />
        </PanZoomViewport>
        <PanZoomViewport
          className={`${viewportClassName} col-start-2 row-start-1`}
          content={content}
          label={labels.second}
          state={view}
          onStateChange={onViewChange}
        >
          <CanvasLayer source={pair.second} label={labels.second} pixelated={pixelated} />
        </PanZoomViewport>
      </div>
    );
  }

  return (
    <div className="relative flex flex-col gap-3">
      <PanZoomViewport
        className={viewportClassName}
        content={content}
        label={labels.viewport}
        state={view}
        onStateChange={onViewChange}
        controls={{ labels: zoomLabels }}
      >
        {mode === "difference" && diff ? (
          <CanvasLayer source={diff} pixelated={pixelated} />
        ) : (
          <>
            <CanvasLayer source={pair.first} pixelated={pixelated} />
            {mode === "blink" && !showsSecond ? null : (
              <CanvasLayer
                source={pair.second}
                pixelated={pixelated}
                style={
                  mode === "slider"
                    ? { clipPath: `inset(0 0 0 ${position}%)` }
                    : mode === "overlay"
                      ? { opacity: opacity / 100 }
                      : undefined
                }
              />
            )}
            {mode === "slider" ? (
              <CompareDivider
                label={labels.divider}
                position={position}
                scale={view.scale}
                onChange={onDividerChange}
              />
            ) : null}
          </>
        )}
      </PanZoomViewport>
      {mode === "blink" ? (
        <CompareBadge side="left" label={showsSecond ? labels.second : labels.first} />
      ) : null}
      {mode === "slider" ? (
        <>
          <CompareBadge side="left" label={labels.first} />
          <CompareBadge side="right" label={labels.second} />
        </>
      ) : null}
    </div>
  );
}
