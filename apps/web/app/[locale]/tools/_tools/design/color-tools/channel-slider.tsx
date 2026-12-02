"use client";

import type { KeyboardEvent, PointerEvent } from "react";

import { cn } from "@workspace/ui/lib/utils";

interface ChannelSliderProps {
  /** The CSS background of the track, such as a hue rainbow. */
  background: string;
  checkerboard?: boolean;
  label: string;
  max: number;
  onChange: (value: number) => void;
  onChangeEnd: () => void;
  step: number;
  thumbColor: string;
  value: number;
  valueText: string;
}

/** A horizontal color channel slider, such as hue or alpha, for pointer and keyboard. */
export function ChannelSlider({
  background,
  checkerboard = false,
  label,
  max,
  onChange,
  onChangeEnd,
  step,
  thumbColor,
  value,
  valueText,
}: ChannelSliderProps) {
  function updateFromPointer(event: PointerEvent<HTMLDivElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();
    const fraction = Math.min(1, Math.max(0, (event.clientX - bounds.left) / bounds.width));
    onChange(fraction * max);
  }

  function handleKey(event: KeyboardEvent<HTMLDivElement>) {
    const largeStep = step * 10;
    const changes: Record<string, number> = {
      ArrowRight: step,
      ArrowUp: step,
      ArrowLeft: -step,
      ArrowDown: -step,
      PageUp: largeStep,
      PageDown: -largeStep,
    };
    let next: number | undefined;
    if (event.key === "Home") next = 0;
    else if (event.key === "End") next = max;
    else if (event.key in changes) {
      const change = changes[event.key] ?? 0;
      next = Math.min(max, Math.max(0, value + (event.shiftKey ? change * 10 : change)));
    }
    if (next === undefined) return;
    event.preventDefault();
    onChange(next);
    onChangeEnd();
  }

  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.round(value * 100) / 100}
      aria-valuetext={valueText}
      className={cn(
        "relative h-7 cursor-pointer touch-none rounded-full shadow-ios-raised outline-none focus-visible:ring-2 focus-visible:ring-ios-tint",
        checkerboard &&
          "bg-[conic-gradient(var(--ios-tertiary-fill)_25%,transparent_0_50%,var(--ios-tertiary-fill)_0_75%,transparent_0)] bg-size-[12px_12px]",
      )}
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
      <span className="absolute inset-0 rounded-full" style={{ background }} />
      <span
        aria-hidden="true"
        className="absolute top-1/2 size-7 -translate-1/2 rounded-full border-3 border-white shadow-ios-raised"
        style={{ left: `${(value / max) * 100}%`, backgroundColor: thumbColor }}
      />
    </div>
  );
}
