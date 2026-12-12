"use client";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type * as React from "react";

import { useRef, useState, type PointerEvent } from "react";

import type { DisplaySize } from "../documents-shared/use-pdf-page-sizes";
import type { DisplayMargins } from "./page-boxes";

import { PdfPageView } from "../documents-shared/pdf-page-view";

interface CropPreviewProps {
  readonly document: PDFDocumentProxy;
  readonly label: string;
  readonly margins: DisplayMargins;
  readonly onChange: (margins: DisplayMargins) => void;
  readonly pageNumber: number;
  readonly size: DisplaySize;
}

interface DragRect {
  readonly bottom: number;
  readonly left: number;
  readonly right: number;
  readonly top: number;
}

function rectFrom(
  start: { readonly x: number; readonly y: number },
  end: { readonly x: number; readonly y: number },
): DragRect {
  return {
    bottom: Math.max(start.y, end.y),
    left: Math.min(start.x, end.x),
    right: Math.max(start.x, end.x),
    top: Math.min(start.y, end.y),
  };
}

export function CropPreview<Props extends CropPreviewProps>({
  document,
  label,
  margins,
  onChange,
  pageNumber,
  size,
}: Readonly<Props>): React.JSX.Element {
  const overlayRef = useRef<SVGSVGElement>(null);
  const dragStartRef = useRef<{ readonly x: number; readonly y: number } | undefined>(undefined);
  const [dragRect, setDragRect] = useState<DragRect>();

  function toPagePoint<EventType extends PointerEvent>(event: Readonly<EventType>) {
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
        onPointerDown={function startDrag<EventType extends React.PointerEvent<SVGSVGElement>>(
          event: Readonly<EventType>,
        ) {
          event.currentTarget.setPointerCapture(event.pointerId);
          dragStartRef.current = toPagePoint(event);
        }}
        onPointerMove={function continueDrag<EventType extends React.PointerEvent<SVGSVGElement>>(
          event: Readonly<EventType>,
        ) {
          const start = dragStartRef.current;
          if (start) setDragRect(rectFrom(start, toPagePoint(event)));
        }}
        onPointerUp={function finishDrag<EventType extends React.PointerEvent<SVGSVGElement>>(
          event: Readonly<EventType>,
        ) {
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
