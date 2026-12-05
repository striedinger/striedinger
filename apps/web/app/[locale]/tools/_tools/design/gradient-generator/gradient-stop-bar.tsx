"use client";

import type { KeyboardEvent, PointerEvent } from "react";

import { cn } from "@workspace/ui/lib/utils";

import type { GradientStop } from "./gradient";

interface GradientStopBarProps {
  background: string;
  label: string;
  onAdd: (position: number) => void;
  onMove: (id: string, position: number) => void;
  onRemove: (id: string) => void;
  onSelect: (id: string) => void;
  selectedId: string;
  stopLabel: (index: number) => string;
  stops: readonly GradientStop[];
}

function positionFromPointer(event: PointerEvent<HTMLElement>, bar: Element) {
  const bounds = bar.getBoundingClientRect();
  return (
    Math.round(Math.min(1, Math.max(0, (event.clientX - bounds.left) / bounds.width)) * 1000) / 10
  );
}

/**
 * The gradient's stops as handles on a bar: tap the bar to add a stop, drag a handle or use
 * the arrow keys to move it, and press Delete to remove it.
 */
export function GradientStopBar({
  background,
  label,
  onAdd,
  onMove,
  onRemove,
  onSelect,
  selectedId,
  stopLabel,
  stops,
}: GradientStopBarProps) {
  function handleKey(event: KeyboardEvent<HTMLButtonElement>, stop: GradientStop) {
    const step = event.shiftKey ? 10 : 1;
    if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
      event.preventDefault();
      onMove(stop.id, Math.max(0, stop.position - step));
    } else if (event.key === "ArrowRight" || event.key === "ArrowUp") {
      event.preventDefault();
      onMove(stop.id, Math.min(100, stop.position + step));
    } else if ((event.key === "Delete" || event.key === "Backspace") && stops.length > 2) {
      event.preventDefault();
      onRemove(stop.id);
    }
  }

  return (
    <div
      role="group"
      aria-label={label}
      className="relative h-10 cursor-copy touch-none rounded-ios-md shadow-ios-raised"
      style={{ background }}
      onPointerDown={function addStop(event) {
        if (event.target === event.currentTarget)
          onAdd(positionFromPointer(event, event.currentTarget));
      }}
    >
      {stops.map(function renderHandle(stop, index) {
        const isSelected = stop.id === selectedId;
        return (
          <button
            key={stop.id}
            type="button"
            role="slider"
            aria-label={stopLabel(index + 1)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={stop.position}
            aria-valuetext={`${String(stop.position)}%`}
            className={cn(
              "absolute top-1/2 h-12 w-5 -translate-1/2 cursor-grab rounded-ios-xs border-3 shadow-ios-raised outline-none focus-visible:ring-2 focus-visible:ring-ios-tint active:cursor-grabbing",
              isSelected ? "z-10 border-ios-tint" : "border-white",
            )}
            style={{ left: `${String(stop.position)}%`, backgroundColor: stop.color }}
            onKeyDown={function moveWithKeys(event) {
              handleKey(event, stop);
            }}
            onFocus={function selectFocused() {
              onSelect(stop.id);
            }}
            onPointerDown={function startDrag(event) {
              event.currentTarget.setPointerCapture(event.pointerId);
              onSelect(stop.id);
            }}
            onPointerMove={function drag(event) {
              const bar = event.currentTarget.parentElement;
              if (bar && event.currentTarget.hasPointerCapture(event.pointerId)) {
                onMove(stop.id, positionFromPointer(event, bar));
              }
            }}
          />
        );
      })}
    </div>
  );
}
