"use client";

import type { KeyboardEvent, PointerEvent } from "react";

interface SaturationValueAreaProps {
  hue: number;
  label: string;
  onChange: (saturation: number, value: number) => void;
  onChangeEnd: () => void;
  saturation: number;
  thumbColor: string;
  value: number;
  valueText: string;
}

/**
 * The square of a color picker: saturation across, brightness up. Arrow keys move the thumb
 * by 1%, or 10% with Shift.
 */
export function SaturationValueArea({
  hue,
  label,
  onChange,
  onChangeEnd,
  saturation,
  thumbColor,
  value,
  valueText,
}: SaturationValueAreaProps) {
  function updateFromPointer(event: PointerEvent<HTMLDivElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (event.clientX - bounds.left) / bounds.width));
    const y = Math.min(1, Math.max(0, (event.clientY - bounds.top) / bounds.height));
    onChange(x, 1 - y);
  }

  function handleKey(event: KeyboardEvent<HTMLDivElement>) {
    const step = event.shiftKey ? 0.1 : 0.01;
    const moves: Record<string, readonly [number, number]> = {
      ArrowRight: [step, 0],
      ArrowLeft: [-step, 0],
      ArrowUp: [0, step],
      ArrowDown: [0, -step],
    };
    const move = moves[event.key];
    if (!move) return;
    event.preventDefault();
    onChange(
      Math.min(1, Math.max(0, saturation + move[0])),
      Math.min(1, Math.max(0, value + move[1])),
    );
    onChangeEnd();
  }

  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(saturation * 100)}
      aria-valuetext={valueText}
      className="relative aspect-4/3 w-full cursor-crosshair touch-none overflow-hidden rounded-ios-lg shadow-ios-raised outline-none focus-visible:ring-2 focus-visible:ring-ios-tint"
      style={{
        backgroundColor: `hsl(${String(hue)} 100% 50%)`,
        backgroundImage:
          "linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, transparent)",
      }}
      onKeyDown={handleKey}
      onPointerDown={function startDrag(event) {
        event.currentTarget.setPointerCapture(event.pointerId);
        updateFromPointer(event);
      }}
      onPointerMove={function drag(event) {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) updateFromPointer(event);
      }}
      onPointerUp={onChangeEnd}
    >
      <span
        aria-hidden="true"
        className="absolute size-6 -translate-1/2 rounded-full border-3 border-white shadow-ios-raised"
        style={{
          left: `${saturation * 100}%`,
          top: `${(1 - value) * 100}%`,
          backgroundColor: thumbColor,
        }}
      />
    </div>
  );
}
