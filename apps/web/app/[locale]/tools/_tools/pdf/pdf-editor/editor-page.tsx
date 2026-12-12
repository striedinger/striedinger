"use client";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type * as React from "react";

import { cn } from "@workspace/ui/lib/utils";
import { useRef, useState, type PointerEvent } from "react";

import type { DisplaySize } from "../documents-shared/use-pdf-page-sizes";
import type { ViewRect } from "../pdf-redact/redaction-geometry";
import type { ResizeHandle } from "./editor-geometry";
import type { EditorObject, PagePoint } from "./editor-objects";

import { PdfPageView } from "../documents-shared/pdf-page-view";
import {
  getStrokePath,
  moveRect,
  rectFromPoints,
  resizeHandles,
  resizeRect,
} from "./editor-geometry";
import { EditorObjectView } from "./editor-object-view";

export interface PageGesture {
  readonly end: PagePoint;
  readonly points: readonly PagePoint[];
  readonly start: PagePoint;
}

interface EditorPageProps {
  readonly document: PDFDocumentProxy;
  readonly freehand: boolean;
  readonly label: string;
  readonly objects: readonly EditorObject[];
  readonly onGesture: (gesture: PageGesture) => void;
  readonly onRectChange: (id: string, rect: ViewRect, handle: ResizeHandle | undefined) => void;
  readonly onSelect: (id?: string) => void;
  readonly pageNumber: number;
  readonly selectedId: string | undefined;
  readonly selecting: boolean;
  readonly size: DisplaySize;
}

type Drag =
  | { readonly kind: "create"; readonly points: PagePoint[]; readonly start: PagePoint }
  | {
      readonly handle: ResizeHandle | undefined;
      readonly id: string;
      readonly kind: "edit";
      readonly origin: ViewRect;
      readonly start: PagePoint;
    };

const keepsAspect = new Set<EditorObject["kind"]>(["image", "text"]);

function findTarget(target: EventTarget) {
  if (!(target instanceof Element)) return { handle: undefined, id: undefined };
  const handleElement = target.closest<SVGElement>("[data-handle]");
  const objectElement = target.closest<SVGElement>("[data-object-id]");
  return {
    handle: resizeHandles.find(function matches(handle) {
      return handle === handleElement?.dataset["handle"];
    }),
    id: objectElement?.dataset["objectId"],
  };
}

export function EditorPage<Props extends EditorPageProps>({
  document,
  freehand,
  label,
  objects,
  onGesture,
  onRectChange,
  onSelect,
  pageNumber,
  selectedId,
  selecting,
  size,
}: Readonly<Props>): React.JSX.Element {
  const overlayRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<Drag | undefined>(undefined);
  const [draft, setDraft] = useState<{
    readonly points: readonly PagePoint[];
    readonly rect: ViewRect;
  }>();
  const [livePlacement, setLivePlacement] = useState<{
    readonly id: string;
    readonly rect: ViewRect;
  }>();
  const handleSize = Math.max(6, size.width / 70);

  function toPagePoint<EventType extends PointerEvent>(event: Readonly<EventType>): PagePoint {
    const bounds = overlayRef.current?.getBoundingClientRect();
    if (!bounds || bounds.width === 0 || bounds.height === 0) return [0, 0];
    return [
      Math.min(
        Math.max(((event.clientX - bounds.left) / bounds.width) * size.width, 0),
        size.width,
      ),
      Math.min(
        Math.max(((event.clientY - bounds.top) / bounds.height) * size.height, 0),
        size.height,
      ),
    ];
  }

  function getEditedRect(drag: Extract<Drag, { readonly kind: "edit" }>, point: PagePoint) {
    const deltaX = point[0] - drag.start[0];
    const deltaY = point[1] - drag.start[1];
    if (!drag.handle) return moveRect(drag.origin, deltaX, deltaY, size);
    const object = objects.find(function isDragged(candidate) {
      return candidate.id === drag.id;
    });
    return resizeRect(
      drag.origin,
      drag.handle,
      deltaX,
      deltaY,
      4,
      object ? keepsAspect.has(object.kind) : false,
    );
  }

  const shownObjects = objects.map(function applyLivePlacement(object) {
    return livePlacement?.id === object.id ? { ...object, rect: livePlacement.rect } : object;
  });
  const selected = shownObjects.find(function isSelected(object) {
    return object.id === selectedId;
  });

  return (
    <PdfPageView document={document} pageNumber={pageNumber} label={label}>
      <svg
        ref={overlayRef}
        viewBox={`0 0 ${size.width} ${size.height}`}
        preserveAspectRatio="none"
        aria-hidden="true"
        className={cn(
          "size-full touch-none select-none",
          selecting ? "cursor-default" : "cursor-crosshair",
        )}
        onPointerDown={function startDrag<EventType extends React.PointerEvent<SVGSVGElement>>(
          event: Readonly<EventType>,
        ) {
          if (event.button !== 0) return;
          const point = toPagePoint(event);
          const target = findTarget(event.target);
          const targetObject = objects.find(function isTarget(object) {
            return object.id === target.id;
          });
          if (selecting && targetObject) {
            event.currentTarget.setPointerCapture(event.pointerId);
            onSelect(targetObject.id);
            dragRef.current = {
              handle: target.handle,
              id: targetObject.id,
              kind: "edit",
              origin: targetObject.rect,
              start: point,
            };
            return;
          }
          if (selecting) {
            onSelect();
            return;
          }
          event.currentTarget.setPointerCapture(event.pointerId);
          dragRef.current = { kind: "create", points: [point], start: point };
        }}
        onPointerMove={function continueDrag<EventType extends React.PointerEvent<SVGSVGElement>>(
          event: Readonly<EventType>,
        ) {
          const drag = dragRef.current;
          if (!drag) return;
          const point = toPagePoint(event);
          if (drag.kind === "edit") {
            setLivePlacement({ id: drag.id, rect: getEditedRect(drag, point) });
            return;
          }
          drag.points.push(point);
          setDraft({ points: [...drag.points], rect: rectFromPoints(drag.start, point) });
        }}
        onPointerUp={function finishDrag<EventType extends React.PointerEvent<SVGSVGElement>>(
          event: Readonly<EventType>,
        ) {
          const drag = dragRef.current;
          dragRef.current = undefined;
          setDraft(undefined);
          setLivePlacement(undefined);
          if (!drag) return;
          const point = toPagePoint(event);
          if (drag.kind === "edit") {
            const rect = getEditedRect(drag, point);
            if (rect !== drag.origin) onRectChange(drag.id, rect, drag.handle);
            return;
          }
          onGesture({ end: point, points: [...drag.points, point], start: drag.start });
        }}
        onPointerCancel={function cancelDrag() {
          dragRef.current = undefined;
          setDraft(undefined);
          setLivePlacement(undefined);
        }}
      >
        {shownObjects.map(function renderObject(object) {
          return (
            <g
              key={object.id}
              data-object-id={object.id}
              className={selecting ? "cursor-move" : undefined}
            >
              <EditorObjectView object={object} />
              <rect
                x={object.rect.left}
                y={object.rect.top}
                width={object.rect.width}
                height={object.rect.height}
                fill="transparent"
                pointerEvents={selecting ? "all" : "none"}
              />
            </g>
          );
        })}
        {selecting && selected ? (
          <g data-object-id={selected.id}>
            <rect
              x={selected.rect.left}
              y={selected.rect.top}
              width={selected.rect.width}
              height={selected.rect.height}
              fill="none"
              className="stroke-ios-tint"
              strokeWidth={handleSize / 6}
              strokeDasharray={`${handleSize / 2} ${handleSize / 3}`}
              pointerEvents="none"
            />
            {selected.kind === "note"
              ? null
              : resizeHandles.map(function renderHandle(handle) {
                  const x = handle.endsWith("w")
                    ? selected.rect.left
                    : selected.rect.left + selected.rect.width;
                  const y = handle.startsWith("n")
                    ? selected.rect.top
                    : selected.rect.top + selected.rect.height;
                  return (
                    <rect
                      key={handle}
                      data-handle={handle}
                      x={x - handleSize / 2}
                      y={y - handleSize / 2}
                      width={handleSize}
                      height={handleSize}
                      rx={handleSize / 4}
                      className={cn(
                        "fill-white stroke-ios-tint",
                        handle === "nw" || handle === "se"
                          ? "cursor-nwse-resize"
                          : "cursor-nesw-resize",
                      )}
                      strokeWidth={handleSize / 6}
                    />
                  );
                })}
          </g>
        ) : null}
        {draft ? (
          freehand ? (
            <path
              d={getStrokePath(draft.points)}
              fill="none"
              className="stroke-ios-tint"
              strokeWidth={2}
              strokeLinecap="round"
            />
          ) : (
            <rect
              x={draft.rect.left}
              y={draft.rect.top}
              width={draft.rect.width}
              height={draft.rect.height}
              className="fill-ios-tint/15 stroke-ios-tint"
              strokeWidth={1}
              strokeDasharray="4 3"
            />
          )
        ) : null}
      </svg>
    </PdfPageView>
  );
}
