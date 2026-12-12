"use client";
import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import type * as React from "react";
import type { PointerEvent } from "react";

import { useEffect, useRef, useState } from "react";

import { normalizeRegion, type PageRegion } from "./render-page-region";

interface PageRegionSelectorProps {
  readonly document: PDFDocumentProxy;
  readonly label: string;
  readonly onRegionChange: (region?: PageRegion) => void;
  readonly pageNumber: number;
  readonly region: PageRegion | undefined;
}

const previewWidth = 1_000;

function toFraction<EventType extends PointerEvent<HTMLDivElement>>(event: Readonly<EventType>) {
  const bounds = event.currentTarget.getBoundingClientRect();
  return {
    x: (event.clientX - bounds.left) / bounds.width,
    y: (event.clientY - bounds.top) / bounds.height,
  };
}

export function PageRegionSelector<Props extends PageRegionSelectorProps>({
  document,
  label,
  onRegionChange,
  pageNumber,
  region,
}: Readonly<Props>): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [aspectRatio, setAspectRatio] = useState("3 / 4");
  const [dragStart, setDragStart] = useState<{ readonly x: number; readonly y: number }>();

  useEffect(
    function renderPreview() {
      let cancelled = false;
      let cancelRender: (() => void) | undefined;
      let page: PDFPageProxy | undefined;
      async function render() {
        page = await document.getPage(pageNumber);
        const canvas = canvasRef.current;
        const context = canvas?.getContext("2d");
        if (cancelled || !canvas || !context) return;
        const natural = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: previewWidth / natural.width });
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        setAspectRatio(`${viewport.width} / ${viewport.height}`);
        const task = page.render({ canvas, canvasContext: context, viewport });
        cancelRender = function cancel() {
          task.cancel();
        };
        await task.promise;
      }
      render().catch(function ignoreCancelledRender() {});
      return function cleanUp() {
        cancelled = true;
        cancelRender?.();
        page?.cleanup();
      };
    },
    [document, pageNumber],
  );

  return (
    <div
      role="application"
      aria-label={label}
      className="relative w-full cursor-crosshair touch-none overflow-hidden bg-white shadow-ios-raised select-none"
      style={{ aspectRatio }}
      onPointerDown={function startSelection<EventType extends React.PointerEvent<HTMLDivElement>>(
        event: Readonly<EventType>,
      ) {
        event.currentTarget.setPointerCapture(event.pointerId);
        const point = toFraction(event);
        setDragStart(point);
        onRegionChange();
      }}
      onPointerMove={function updateSelection<EventType extends React.PointerEvent<HTMLDivElement>>(
        event: Readonly<EventType>,
      ) {
        if (!dragStart) return;
        const point = toFraction(event);
        onRegionChange(normalizeRegion(dragStart.x, dragStart.y, point.x, point.y));
      }}
      onPointerUp={function endSelection<EventType extends React.PointerEvent<HTMLDivElement>>(
        event: Readonly<EventType>,
      ) {
        if (!dragStart) return;
        const point = toFraction(event);
        const next = normalizeRegion(dragStart.x, dragStart.y, point.x, point.y);
        setDragStart(undefined);
        onRegionChange(next.width > 0.005 && next.height > 0.005 ? next : undefined);
      }}
    >
      <canvas ref={canvasRef} className="size-full" />
      {region ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute border-2 border-ios-tint bg-ios-tint/10 shadow-[0_0_0_9999px] shadow-ios-gray5-dark/60"
          style={{
            height: `${region.height * 100}%`,
            left: `${region.x * 100}%`,
            top: `${region.y * 100}%`,
            width: `${region.width * 100}%`,
          }}
        />
      ) : null}
    </div>
  );
}
