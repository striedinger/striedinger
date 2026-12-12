"use client";
import type * as React from "react";
import type { KeyboardEvent, PointerEvent, ReactNode } from "react";

interface FocusDragSurfaceProps {
  readonly children: ReactNode;
  readonly focusX: number;
  readonly focusY: number;
  readonly label: string;
  readonly onFocus: (focusX: number, focusY: number) => void;
}

function clampFraction(value: number) {
  return Math.min(1, Math.max(0, value));
}

const keyboardStep = 0.05;

function capturePointer<EventType extends PointerEvent<HTMLDivElement>>(
  event: Readonly<EventType>,
) {
  event.currentTarget.setPointerCapture(event.pointerId);
}

export function FocusDragSurface<Props extends FocusDragSurfaceProps>({
  children,
  focusX,
  focusY,
  label,
  onFocus,
}: Readonly<Props>): React.JSX.Element {
  function moveWithPointer<EventType extends PointerEvent<HTMLDivElement>>(
    event: Readonly<EventType>,
  ) {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    onFocus(
      clampFraction(focusX - event.movementX / bounds.width),
      clampFraction(focusY - event.movementY / bounds.height),
    );
  }

  function moveWithKeyboard<EventType extends KeyboardEvent<HTMLInputElement>>(
    event: Readonly<EventType>,
  ) {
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
      className="relative size-full cursor-grab touch-none outline-none select-none focus-within:ring-2 focus-within:ring-ios-tint/60 active:cursor-grabbing"
      onPointerDown={capturePointer}
      onPointerMove={moveWithPointer}
    >
      <input
        type="range"
        step="1"
        aria-label={label}
        min={0}
        max={100}
        value={Math.round(focusX * 100)}
        aria-valuetext={`${Math.round(focusX * 100)}%, ${Math.round(focusY * 100)}%`}
        onKeyDown={moveWithKeyboard}
        onChange={function changeValue(event: {
          readonly currentTarget: { readonly valueAsNumber: number };
        }) {
          const next = event.currentTarget.valueAsNumber;
          onFocus(next / 100, focusY);
        }}
        className="sr-only"
      />
      {children}
    </div>
  );
}
