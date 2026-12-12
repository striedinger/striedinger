"use client";
import type * as React from "react";
import type { PointerEvent } from "react";

type Edge = "top" | "right" | "bottom" | "left";

interface RadiusHandleProps {
  readonly edge: Edge;
  readonly fraction: number;
  readonly label: string;
  readonly onChange: (fraction: number) => void;
  readonly valueText: string;
}

function readFraction<EventType extends PointerEvent<HTMLInputElement>>(
  event: Readonly<EventType>,
  edge: Edge,
): number | undefined {
  const box = event.currentTarget.parentElement?.getBoundingClientRect();
  if (!box) return undefined;
  const isHorizontal = edge === "top" || edge === "bottom";
  const fraction = isHorizontal
    ? (event.clientX - box.left) / box.width
    : (event.clientY - box.top) / box.height;
  return Math.min(1, Math.max(0, fraction));
}

function capturePointer<EventType extends PointerEvent<HTMLInputElement>>(
  event: Readonly<EventType>,
) {
  event.currentTarget.setPointerCapture(event.pointerId);
}

export function RadiusHandle({
  edge,
  fraction,
  label,
  onChange,
  valueText,
}: RadiusHandleProps): React.JSX.Element {
  const isHorizontal = edge === "top" || edge === "bottom";
  const position = `${String(fraction * 100)}%`;

  return (
    <input
      type="range"
      step="1"
      aria-label={label}
      min={0}
      max={100}
      value={Math.round(fraction * 100)}
      aria-valuetext={valueText}
      onKeyDown={function moveWithKeys<EventType extends React.KeyboardEvent<HTMLInputElement>>(
        event: Readonly<EventType>,
      ) {
        const step = event.shiftKey ? 0.1 : 0.01;
        const increase = event.key === "ArrowRight" || event.key === "ArrowDown";
        const decrease = event.key === "ArrowLeft" || event.key === "ArrowUp";
        if (!increase && !decrease) return;
        event.preventDefault();
        onChange(Math.min(1, Math.max(0, fraction + (increase ? step : -step))));
      }}
      onChange={function changeValue(event: {
        readonly currentTarget: { readonly valueAsNumber: number };
      }) {
        const next = event.currentTarget.valueAsNumber;
        onChange(next / 100);
      }}
      className="absolute size-5 -translate-1/2 cursor-grab touch-none appearance-none rounded-full border-3 border-white bg-ios-tint shadow-ios-raised outline-none focus-visible:ring-2 focus-visible:ring-ios-tint focus-visible:ring-offset-2 active:cursor-grabbing [&::-moz-range-thumb]:opacity-0 [&::-webkit-slider-thumb]:appearance-none"
      style={
        isHorizontal
          ? { left: position, top: edge === "top" ? "0%" : "100%" }
          : { top: position, left: edge === "left" ? "0%" : "100%" }
      }
      onPointerDown={capturePointer}
      onPointerMove={function drag<EventType extends React.PointerEvent<HTMLInputElement>>(
        event: Readonly<EventType>,
      ) {
        if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
        const next = readFraction(event, edge);
        if (next !== undefined) onChange(next);
      }}
    />
  );
}
