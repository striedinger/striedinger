"use client";
import type * as React from "react";
import type { KeyboardEvent, PointerEvent } from "react";

import { cn } from "@workspace/ui/lib/utils";

interface ChannelSliderProps {
  readonly background: string;
  readonly checkerboard?: boolean;
  readonly label: string;
  readonly max: number;
  readonly onChange: (value: number) => void;
  readonly onChangeEnd: () => void;
  readonly step: number;
  readonly thumbColor: string;
  readonly value: number;
  readonly valueText: string;
}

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
}: ChannelSliderProps): React.JSX.Element {
  function updateFromPointer<EventType extends PointerEvent<HTMLDivElement>>(
    event: Readonly<EventType>,
  ) {
    const bounds = event.currentTarget.getBoundingClientRect();
    const fraction = Math.min(1, Math.max(0, (event.clientX - bounds.left) / bounds.width));
    onChange(fraction * max);
  }

  function handleKey<EventType extends KeyboardEvent<HTMLInputElement>>(
    event: Readonly<EventType>,
  ) {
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
      className={cn(
        "relative h-7 cursor-pointer touch-none rounded-full shadow-ios-raised outline-none focus-within:ring-2 focus-within:ring-ios-tint",
        checkerboard &&
          "bg-[conic-gradient(var(--ios-tertiary-fill)_25%,transparent_0_50%,var(--ios-tertiary-fill)_0_75%,transparent_0)] bg-size-[12px_12px]",
      )}
      onPointerDown={function startDrag<EventType extends React.PointerEvent<HTMLDivElement>>(
        event: Readonly<EventType>,
      ) {
        event.currentTarget.setPointerCapture(event.pointerId);
        updateFromPointer(event);
      }}
      onPointerMove={function drag<EventType extends React.PointerEvent<HTMLDivElement>>(
        event: Readonly<EventType>,
      ) {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) updateFromPointer(event);
      }}
      onPointerUp={onChangeEnd}
    >
      <input
        type="range"
        step="0.01"
        aria-label={label}
        min={0}
        max={max}
        value={Math.round(value * 100) / 100}
        aria-valuetext={valueText}
        onKeyDown={handleKey}
        onChange={function changeValue(event: {
          readonly currentTarget: { readonly valueAsNumber: number };
        }) {
          const next = event.currentTarget.valueAsNumber;
          onChange(next);
          onChangeEnd();
        }}
        className="sr-only"
      />
      <span className="absolute inset-0 rounded-full" style={{ background }} />
      <span
        aria-hidden="true"
        className="absolute top-1/2 size-7 -translate-1/2 rounded-full border-3 border-white shadow-ios-raised"
        style={{ left: `${(value / max) * 100}%`, backgroundColor: thumbColor }}
      />
    </div>
  );
}
