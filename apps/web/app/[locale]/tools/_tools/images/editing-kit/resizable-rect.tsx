"use client";
import type * as React from "react";
import type { PointerEvent as ReactPointerEvent } from "react";

import { cn } from "@workspace/ui/lib/utils";
import { useRef } from "react";

import {
  moveRectWithin,
  resizeHandles,
  resizeRect,
  type Rect,
  type ResizeHandle,
  type Size,
} from "./geometry";
import { getArrowKeyDelta, startPointerDrag } from "./pointer-drag";

interface ResizableRectProps {
  readonly aspect: number | null;
  readonly bounds: Size;
  readonly isSelected: boolean;
  readonly label: string;
  readonly onChange: (rect: Rect) => void;
  readonly onDelete?: () => void;
  readonly onSelect?: () => void;
  readonly rect: Rect;
  readonly variant: "crop" | "region";
}

const handlePositions: Readonly<Record<ResizeHandle, readonly [number, number]>> = {
  nw: [0, 0],
  n: [0.5, 0],
  ne: [1, 0],
  e: [1, 0.5],
  se: [1, 1],
  s: [0.5, 1],
  sw: [0, 1],
  w: [0, 0.5],
};

const thirdCells = ["nw", "n", "ne", "w", "c", "e", "sw", "s", "se"] as const;

const keyboardShortcuts = [
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
  "Alt+ArrowLeft",
  "Alt+ArrowRight",
  "Alt+ArrowUp",
  "Alt+ArrowDown",
].join(" ");

export function ResizableRect({
  aspect,
  bounds,
  isSelected,
  label,
  onChange,
  onDelete,
  onSelect,
  rect,
  variant,
}: ResizableRectProps): React.JSX.Element {
  const boxRef = useRef<HTMLButtonElement>(null);
  const minSize = Math.max(4, Math.min(bounds.width, bounds.height) * 0.02);

  function getImagePixelsPerCssPixel() {
    const width = boxRef.current?.getBoundingClientRect().width ?? 0;
    return width > 0 ? rect.width / width : 1;
  }

  function startMoving<EventType extends ReactPointerEvent<HTMLButtonElement>>(
    event: Readonly<EventType>,
  ) {
    event.stopPropagation();
    onSelect?.();
    const start = rect;
    const scale = getImagePixelsPerCssPixel();
    startPointerDrag(event, {
      onMove(delta) {
        onChange(moveRectWithin(start, { x: delta.x * scale, y: delta.y * scale }, bounds));
      },
    });
  }

  function startResizing<EventType extends ReactPointerEvent<HTMLSpanElement>>(
    event: Readonly<EventType>,
    handle: ResizeHandle,
  ) {
    event.stopPropagation();
    onSelect?.();
    const start = rect;
    const scale = getImagePixelsPerCssPixel();
    startPointerDrag(event, {
      onMove(delta) {
        onChange(
          resizeRect(
            start,
            handle,
            { x: delta.x * scale, y: delta.y * scale },
            bounds,
            aspect,
            minSize,
          ),
        );
      },
    });
  }

  const showHandles = variant === "crop" || isSelected;

  return (
    <button
      ref={boxRef}
      type="button"
      aria-label={label}
      aria-pressed={variant === "region" ? isSelected : undefined}
      aria-keyshortcuts={keyboardShortcuts}
      className={cn(
        "absolute cursor-move touch-none outline-none focus-visible:ring-2 focus-visible:ring-ios-tint",
        variant === "crop"
          ? "border border-white/90"
          : isSelected
            ? "border-2 border-ios-tint bg-ios-tint/10"
            : "border-2 border-dashed border-white/90 bg-black/5",
      )}
      style={{
        left: `${(rect.x / bounds.width) * 100}%`,
        top: `${(rect.y / bounds.height) * 100}%`,
        width: `${(rect.width / bounds.width) * 100}%`,
        height: `${(rect.height / bounds.height) * 100}%`,
        boxShadow: variant === "crop" ? "0 0 0 100vmax rgb(0 0 0 / 0.5)" : undefined,
      }}
      onPointerDown={startMoving}
      onKeyDown={function handleKey<EventType extends React.KeyboardEvent<HTMLButtonElement>>(
        event: Readonly<EventType>,
      ) {
        if ((event.key === "Delete" || event.key === "Backspace") && onDelete) {
          event.preventDefault();
          onDelete();
          return;
        }
        const delta = getArrowKeyDelta(event, Math.max(1, bounds.width / 200));
        if (!delta) return;
        event.preventDefault();
        onChange(
          event.altKey
            ? resizeRect(rect, "se", delta, bounds, aspect, minSize)
            : moveRectWithin(rect, delta, bounds),
        );
      }}
    >
      {variant === "crop" ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3"
        >
          {thirdCells.map(function renderThird(cell) {
            return <span key={cell} className="border-[0.5px] border-white/40" />;
          })}
        </span>
      ) : null}
      {showHandles
        ? resizeHandles.map(function renderHandle(handle) {
            const [x, y] = handlePositions[handle];
            return (
              <span
                key={handle}
                aria-hidden="true"
                className="absolute flex size-8 -translate-1/2 touch-none items-center justify-center"
                style={{ left: `${x * 100}%`, top: `${y * 100}%`, cursor: `${handle}-resize` }}
                onPointerDown={function startHandleDrag<
                  EventType extends React.PointerEvent<HTMLSpanElement>,
                >(event: Readonly<EventType>) {
                  startResizing(event, handle);
                }}
              >
                <span className="size-3.5 rounded-full bg-white shadow-ios-raised ring-1 ring-black/20" />
              </span>
            );
          })
        : null}
    </button>
  );
}
