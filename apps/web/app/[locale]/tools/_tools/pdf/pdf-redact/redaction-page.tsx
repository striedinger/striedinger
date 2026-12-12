"use client";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type * as React from "react";

import { useRef, useState, type PointerEvent } from "react";

import type { DisplaySize } from "../documents-shared/use-pdf-page-sizes";
import type { Redaction } from "./find-redactions";
import type { ViewRect } from "./redaction-geometry";

import { PdfPageView } from "../documents-shared/pdf-page-view";

interface RedactionPageProps {
  readonly document: PDFDocumentProxy;
  readonly label: string;
  readonly onDraw: (rect: ViewRect) => void;
  readonly pageNumber: number;
  readonly redactions: readonly Redaction[];
  readonly size: DisplaySize;
}

function normalize(
  start: { readonly x: number; readonly y: number },
  end: { readonly x: number; readonly y: number },
): ViewRect {
  return {
    height: Math.abs(end.y - start.y),
    left: Math.min(start.x, end.x),
    top: Math.min(start.y, end.y),
    width: Math.abs(end.x - start.x),
  };
}

export function RedactionPage<Props extends RedactionPageProps>({
  document,
  label,
  onDraw,
  pageNumber,
  redactions,
  size,
}: Readonly<Props>): React.JSX.Element {
  const overlayRef = useRef<SVGSVGElement>(null);
  const startRef = useRef<{ readonly x: number; readonly y: number } | undefined>(undefined);
  const [draft, setDraft] = useState<ViewRect>();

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
        onPointerDown={function startDrawing<EventType extends React.PointerEvent<SVGSVGElement>>(
          event: Readonly<EventType>,
        ) {
          event.currentTarget.setPointerCapture(event.pointerId);
          startRef.current = toPagePoint(event);
        }}
        onPointerMove={function continueDrawing<
          EventType extends React.PointerEvent<SVGSVGElement>,
        >(event: Readonly<EventType>) {
          const start = startRef.current;
          if (start) setDraft(normalize(start, toPagePoint(event)));
        }}
        onPointerUp={function finishDrawing<EventType extends React.PointerEvent<SVGSVGElement>>(
          event: Readonly<EventType>,
        ) {
          const start = startRef.current;
          startRef.current = undefined;
          setDraft(undefined);
          if (!start) return;
          const rect = normalize(start, toPagePoint(event));
          if (rect.width >= 3 && rect.height >= 3) onDraw(rect);
        }}
        onPointerCancel={function cancelDrawing() {
          startRef.current = undefined;
          setDraft(undefined);
        }}
      >
        {redactions.flatMap(function renderRedaction(redaction) {
          return redaction.rects.map(function renderRect(rect) {
            return (
              <rect
                key={`${redaction.id}-${rect.left}-${rect.top}`}
                x={rect.left}
                y={rect.top}
                width={rect.width}
                height={rect.height}
                className={
                  redaction.include
                    ? "fill-black/80 stroke-ios-red"
                    : "fill-transparent stroke-ios-secondary-label"
                }
                strokeWidth={0.75}
                strokeDasharray={redaction.include ? undefined : "3 2"}
              />
            );
          });
        })}
        {draft ? (
          <rect
            x={draft.left}
            y={draft.top}
            width={draft.width}
            height={draft.height}
            className="fill-black/50 stroke-ios-red"
            strokeWidth={0.75}
          />
        ) : null}
      </svg>
    </PdfPageView>
  );
}
