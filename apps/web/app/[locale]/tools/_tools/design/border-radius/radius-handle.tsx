"use client";

import type { PointerEvent } from "react";

type Edge = "top" | "right" | "bottom" | "left";

interface RadiusHandleProps {
  edge: Edge;
  /** Where the handle sits along its edge, from 0 (left or top) to 1. */
  fraction: number;
  label: string;
  onChange: (fraction: number) => void;
  valueText: string;
}

function readFraction(event: PointerEvent<HTMLButtonElement>, edge: Edge) {
  const box = event.currentTarget.parentElement?.getBoundingClientRect();
  if (!box) return undefined;
  const isHorizontal = edge === "top" || edge === "bottom";
  const fraction = isHorizontal
    ? (event.clientX - box.left) / box.width
    : (event.clientY - box.top) / box.height;
  return Math.min(1, Math.max(0, fraction));
}

function capturePointer(event: PointerEvent<HTMLButtonElement>) {
  event.currentTarget.setPointerCapture(event.pointerId);
}

/** A draggable dot on an edge of the preview box that sets one corner radius. */
export function RadiusHandle({ edge, fraction, label, onChange, valueText }: RadiusHandleProps) {
  const isHorizontal = edge === "top" || edge === "bottom";
  const position = `${String(fraction * 100)}%`;

  return (
    <button
      type="button"
      role="slider"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(fraction * 100)}
      aria-valuetext={valueText}
      className="absolute size-5 -translate-1/2 cursor-grab touch-none rounded-full border-3 border-white bg-ios-tint shadow-ios-raised outline-none focus-visible:ring-2 focus-visible:ring-ios-tint focus-visible:ring-offset-2 active:cursor-grabbing"
      style={
        isHorizontal
          ? { left: position, top: edge === "top" ? "0%" : "100%" }
          : { top: position, left: edge === "left" ? "0%" : "100%" }
      }
      onKeyDown={function moveWithKeys(event) {
        const step = event.shiftKey ? 0.1 : 0.01;
        const increase = event.key === "ArrowRight" || event.key === "ArrowDown";
        const decrease = event.key === "ArrowLeft" || event.key === "ArrowUp";
        if (!increase && !decrease) return;
        event.preventDefault();
        onChange(Math.min(1, Math.max(0, fraction + (increase ? step : -step))));
      }}
      onPointerDown={capturePointer}
      onPointerMove={function drag(event) {
        if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
        const next = readFraction(event, edge);
        if (next !== undefined) onChange(next);
      }}
    />
  );
}
