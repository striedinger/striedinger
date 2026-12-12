"use client";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useRef } from "react";

import type { PixelRectangle } from "./viewer-geometry";

import { usePageCanvas } from "./use-page-canvas";

export interface PageHighlight {
  readonly current: boolean;
  readonly id: string;
  readonly rectangle: PixelRectangle;
}

interface ViewerPageProps {
  readonly document: PDFDocumentProxy;
  readonly height: number;
  readonly highlights: readonly PageHighlight[];
  readonly label: string;
  readonly pageNumber: number;
  readonly scale: number;
  readonly top: number;
  readonly width: number;
}

export function ViewerPage<Props extends ViewerPageProps>({
  document,
  height,
  highlights,
  label,
  pageNumber,
  scale,
  top,
  width,
}: Readonly<Props>): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const isDrawn = usePageCanvas(canvasRef, document, pageNumber, scale);

  return (
    <figure
      aria-label={label}
      className="absolute left-1/2 -translate-x-1/2 overflow-hidden bg-white shadow-ios-raised"
      style={{ height, top, width }}
    >
      <canvas ref={canvasRef} className="size-full" />
      {isDrawn ? null : (
        <span className="absolute inset-0 flex items-center justify-center bg-white">
          <span className="size-7 animate-spin rounded-full border-[3px] border-ios-separator border-t-ios-secondary-label motion-reduce:animate-pulse" />
        </span>
      )}
      {highlights.map(function renderHighlight(highlight) {
        return (
          <span
            key={highlight.id}
            className={cn(
              "pointer-events-none absolute rounded-[2px] mix-blend-multiply",
              highlight.current ? "bg-ios-orange/60" : "bg-ios-yellow/45",
            )}
            style={{
              height: highlight.rectangle.height,
              left: highlight.rectangle.x,
              top: highlight.rectangle.y,
              width: highlight.rectangle.width,
            }}
          />
        );
      })}
      <Text
        as="span"
        aria-hidden="true"
        className="absolute right-2 bottom-2 rounded-full bg-ios-gray5-dark/70 px-2.5 py-0.5 text-ios-caption1 font-medium text-white tabular-nums backdrop-blur-md"
      >
        {pageNumber}
      </Text>
    </figure>
  );
}
