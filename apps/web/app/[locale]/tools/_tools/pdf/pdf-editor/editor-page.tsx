"use client";

import type { PDFDocumentProxy } from "pdfjs-dist";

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

/** A finished drag or tap on empty page space with a drawing tool. */
export interface PageGesture {
  end: PagePoint;
  points: PagePoint[];
  start: PagePoint;
}

interface EditorPageProps {
  document: PDFDocumentProxy;
  /** True for tools that draw freehand, so the draft follows the pointer's path. */
  freehand: boolean;
  label: string;
  objects: readonly EditorObject[];
  onGesture: (gesture: PageGesture) => void;
  onRectChange: (id: string, rect: ViewRect, handle: ResizeHandle | undefined) => void;
  onSelect: (id: string | undefined) => void;
  pageNumber: number;
  selectedId: string | undefined;
  /** False while a drawing tool is active: drags then create objects instead of moving them. */
  selecting: boolean;
  size: DisplaySize;
}

type Drag =
  | { kind: "create"; points: PagePoint[]; start: PagePoint }
  | {
      handle: ResizeHandle | undefined;
      id: string;
      kind: "edit";
      origin: ViewRect;
      start: PagePoint;
    };

const keepsAspect = new Set<EditorObject["kind"]>(["image", "text"]);

function findTarget(target: EventTarget) {
  if (!(target instanceof Element)) return { handle: undefined, id: undefined };
  const handleElement = target.closest("[data-handle]");
  const objectElement = target.closest("[data-object-id]");
  return {
    handle: (handleElement?.getAttribute("data-handle") ?? undefined) as ResizeHandle | undefined,
    id: objectElement?.getAttribute("data-object-id") ?? undefined,
  };
}

/** A page with the editor's objects over it, where objects are drawn, picked, moved, and resized. */
export function EditorPage({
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
}: EditorPageProps) {
  const overlayRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<Drag | undefined>(undefined);
  const [draft, setDraft] = useState<{ points: PagePoint[]; rect: ViewRect }>();
  const [livePlacement, setLivePlacement] = useState<{ id: string; rect: ViewRect }>();
  const handleSize = Math.max(6, size.width / 70);

  function toPagePoint(event: PointerEvent): PagePoint {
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

  function getEditedRect(drag: Extract<Drag, { kind: "edit" }>, point: PagePoint) {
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
        onPointerDown={function startDrag(event) {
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
            onSelect(undefined);
            return;
          }
          event.currentTarget.setPointerCapture(event.pointerId);
          dragRef.current = { kind: "create", points: [point], start: point };
        }}
        onPointerMove={function continueDrag(event) {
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
        onPointerUp={function finishDrag(event) {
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
