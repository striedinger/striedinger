"use client";

import type { PointerEvent as ReactPointerEvent } from "react";

interface CompareDividerProps {
  label: string;
  onChange: (position: number) => void;
  /** From 0 to 100, the share of the width showing the first image. */
  position: number;
  /** The current zoom, so the handle keeps its size on screen. */
  scale: number;
}

function clampPosition(value: number) {
  return Math.min(100, Math.max(0, value));
}

/** The draggable line between the two images in slider mode, also movable with arrow keys. */
export function CompareDivider({ label, onChange, position, scale }: CompareDividerProps) {
  function moveTo(event: ReactPointerEvent<HTMLElement>) {
    const layer = event.currentTarget.parentElement?.getBoundingClientRect();
    if (!layer || layer.width === 0) return;
    onChange(clampPosition(((event.clientX - layer.left) / layer.width) * 100));
  }

  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(position)}
      className="absolute inset-y-0 z-10 flex -translate-x-1/2 cursor-ew-resize touch-none justify-center outline-none focus-visible:[&>span:last-child]:ring-2 focus-visible:[&>span:last-child]:ring-ios-tint"
      style={{ left: `${position}%`, width: 40 / scale }}
      onPointerDown={function startDragging(event) {
        event.stopPropagation();
        event.currentTarget.setPointerCapture(event.pointerId);
        moveTo(event);
      }}
      onPointerMove={function drag(event) {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) moveTo(event);
      }}
      onKeyDown={function moveWithKeys(event) {
        const step = event.shiftKey ? 10 : 1;
        if (event.key === "ArrowLeft") onChange(clampPosition(position - step));
        else if (event.key === "ArrowRight") onChange(clampPosition(position + step));
        else if (event.key === "Home") onChange(0);
        else if (event.key === "End") onChange(100);
        else return;
        event.preventDefault();
      }}
    >
      <span
        aria-hidden="true"
        className="h-full bg-white shadow-ios-raised"
        style={{ width: 2 / scale }}
      />
      <span
        aria-hidden="true"
        className="absolute top-1/2 size-9 -translate-y-1/2 rounded-full border-2 border-white bg-black/30 shadow-ios-raised backdrop-blur-sm"
        style={{ scale: String(1 / scale) }}
      />
    </div>
  );
}
