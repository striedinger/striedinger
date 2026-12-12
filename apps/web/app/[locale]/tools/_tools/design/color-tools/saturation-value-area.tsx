"use client";
import type * as React from "react";
import type { KeyboardEvent, PointerEvent } from "react";

interface SaturationValueAreaProps {
  readonly hue: number;
  readonly label: string;
  readonly onChange: (saturation: number, value: number) => void;
  readonly onChangeEnd: () => void;
  readonly saturation: number;
  readonly thumbColor: string;
  readonly value: number;
  readonly valueText: string;
}

export function SaturationValueArea({
  hue,
  label,
  onChange,
  onChangeEnd,
  saturation,
  thumbColor,
  value,
  valueText,
}: SaturationValueAreaProps): React.JSX.Element {
  function updateFromPointer<EventType extends PointerEvent<HTMLDivElement>>(
    event: Readonly<EventType>,
  ) {
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (event.clientX - bounds.left) / bounds.width));
    const y = Math.min(1, Math.max(0, (event.clientY - bounds.top) / bounds.height));
    onChange(x, 1 - y);
  }

  function handleKey<EventType extends KeyboardEvent<HTMLInputElement>>(
    event: Readonly<EventType>,
  ) {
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
      className="relative aspect-4/3 w-full cursor-crosshair touch-none overflow-hidden rounded-ios-lg shadow-ios-raised outline-none focus-within:ring-2 focus-within:ring-ios-tint"
      style={{
        backgroundColor: `hsl(${String(hue)} 100% 50%)`,
        backgroundImage:
          "linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, transparent)",
      }}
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
        step="1"
        aria-label={label}
        min={0}
        max={100}
        value={Math.round(saturation * 100)}
        aria-valuetext={valueText}
        onKeyDown={handleKey}
        onChange={function changeValue(event: {
          readonly currentTarget: { readonly valueAsNumber: number };
        }) {
          const next = event.currentTarget.valueAsNumber;
          onChange(next / 100, value);
          onChangeEnd();
        }}
        className="sr-only"
      />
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
