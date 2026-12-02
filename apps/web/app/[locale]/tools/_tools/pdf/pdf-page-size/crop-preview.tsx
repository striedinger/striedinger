"use client";

import type { PDFDocumentProxy } from "pdfjs-dist";

import { useRef, useState, type PointerEvent } from "react";

import type { DisplaySize } from "../documents-shared/use-pdf-page-sizes";
import type { DisplayMargins } from "./page-boxes";

import { PdfPageView } from "../documents-shared/pdf-page-view";

interface CropPreviewProps {
  document: PDFDocumentProxy;
  label: string;
  margins: DisplayMargins;
  onChange: (margins: DisplayMargins) => void;
  pageNumber: number;
  size: DisplaySize;
}

interface DragRect {
  bottom: number;
  left: number;
  right: number;
  top: number;
}

function rectFrom(start: { x: number; y: number }, end: { x: number; y: number }): DragRect {
  return {
    bottom: Math.max(start.y, end.y),
    left: Math.min(start.x, end.x),
    right: Math.max(start.x, end.x),
    top: Math.min(start.y, end.y),
  };
}

/** A page with the area to keep outlined; dragging across the page draws a new crop. */
export function CropPreview({
  document,
  label,
  margins,
  onChange,
  pageNumber,
  size,
}: CropPreviewProps) {
  const overlayRef = useRef<SVGSVGElement>(null);
  const dragStartRef = useRef<{ x: number; y: number } | undefined>(undefined);
  const [dragRect, setDragRect] = useState<DragRect>();

  function toPagePoint(event: PointerEvent) {
    const bounds = overlayRef.current?.getBoundingClientRect();
    if (!bounds) return { x: 0, y: 0 };
    return {
      x: Math.min(
        Math.max(((event.clientX - bounds.left) / bounds.width) * size.width, 0),
        size.width,
      ),
      y: Math.min(
        Math.max(((event.clientY - bounds.top) / bounds.height) * size.height, 0),
        size.height,
      ),
    };
  }

  const keep = dragRect ?? {
    bottom: size.height - margins.bottom,
    left: margins.left,
    right: size.width - margins.right,
    top: margins.top,
  };

  return (
    <PdfPageView
      document={document}
      pageNumber={pageNumber}
      label={label}
      className="rounded-ios-xs"
    >
      <svg
        ref={overlayRef}
        viewBox={`0 0 ${size.width} ${size.height}`}
        preserveAspectRatio="none"
        aria-hidden="true"
        className="size-full cursor-crosshair touch-none"
        onPointerDown={function startDrag(event) {
          event.currentTarget.setPointerCapture(event.pointerId);
          dragStartRef.current = toPagePoint(event);
        }}
        onPointerMove={function continueDrag(event) {
          const start = dragStartRef.current;
          if (start) setDragRect(rectFrom(start, toPagePoint(event)));
        }}
        onPointerUp={function finishDrag(event) {
          const start = dragStartRef.current;
          dragStartRef.current = undefined;
          setDragRect(undefined);
          if (!start) return;
          const rect = rectFrom(start, toPagePoint(event));
          if (rect.right - rect.left < 4 || rect.bottom - rect.top < 4) return;
          onChange({
            bottom: Math.round(size.height - rect.bottom),
            left: Math.round(rect.left),
            right: Math.round(size.width - rect.right),
            top: Math.round(rect.top),
          });
        }}
        onPointerCancel={function cancelDrag() {
          dragStartRef.current = undefined;
          setDragRect(undefined);
        }}
      >
        <path
          fillRule="evenodd"
          className="fill-black/45"
          d={`M0 0H${size.width}V${size.height}H0Z M${keep.left} ${keep.top}H${keep.right}V${keep.bottom}H${keep.left}Z`}
        />
        <rect
          x={keep.left}
          y={keep.top}
          width={Math.max(0, keep.right - keep.left)}
          height={Math.max(0, keep.bottom - keep.top)}
          className="fill-none stroke-ios-tint"
          strokeWidth={Math.max(size.width, size.height) / 300}
          strokeDasharray={`${size.width / 80} ${size.width / 120}`}
        />
      </svg>
    </PdfPageView>
  );
}
