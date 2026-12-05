"use client";

import type { KeyboardEvent, PointerEvent, ReactNode } from "react";

interface FocusDragSurfaceProps {
  children: ReactNode;
  focusX: number;
  focusY: number;
  label: string;
  onFocus: (focusX: number, focusY: number) => void;
}

function clampFraction(value: number) {
  return Math.min(1, Math.max(0, value));
}

const keyboardStep = 0.05;

function capturePointer(event: PointerEvent<HTMLDivElement>) {
  event.currentTarget.setPointerCapture(event.pointerId);
}

/**
 * Lets a person drag over a preview, or use the arrow keys, to choose which part of a photo
 * stays in view. Dragging moves the photo with the pointer, like panning a crop.
 */
export function FocusDragSurface({
  children,
  focusX,
  focusY,
  label,
  onFocus,
}: FocusDragSurfaceProps) {
  function moveWithPointer(event: PointerEvent<HTMLDivElement>) {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    onFocus(
      clampFraction(focusX - event.movementX / bounds.width),
      clampFraction(focusY - event.movementY / bounds.height),
    );
  }

  function moveWithKeyboard(event: KeyboardEvent<HTMLDivElement>) {
    const moves: Partial<Record<string, readonly [number, number]>> = {
      ArrowLeft: [-keyboardStep, 0],
      ArrowRight: [keyboardStep, 0],
      ArrowUp: [0, -keyboardStep],
      ArrowDown: [0, keyboardStep],
    };
    const move = moves[event.key];
    if (!move) return;
    event.preventDefault();
    onFocus(clampFraction(focusX + move[0]), clampFraction(focusY + move[1]));
  }

  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(focusX * 100)}
      aria-valuetext={`${Math.round(focusX * 100)}%, ${Math.round(focusY * 100)}%`}
      className="relative size-full cursor-grab touch-none outline-none select-none focus-visible:ring-2 focus-visible:ring-ios-tint/60 active:cursor-grabbing"
      onPointerDown={capturePointer}
      onPointerMove={moveWithPointer}
      onKeyDown={moveWithKeyboard}
    >
      {children}
    </div>
  );
}
