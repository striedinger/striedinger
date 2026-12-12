"use client";
import type * as React from "react";
import type { KeyboardEvent, PointerEvent } from "react";

import { cn } from "@workspace/ui/lib/utils";

import type { GradientStop } from "./gradient";

interface GradientStopBarProps {
  readonly background: string;
  readonly label: string;
  readonly onAdd: (position: number) => void;
  readonly onMove: (id: string, position: number) => void;
  readonly onRemove: (id: string) => void;
  readonly onSelect: (id: string) => void;
  readonly selectedId: string;
  readonly stopLabel: (index: number) => string;
  readonly stops: readonly GradientStop[];
}

function positionFromPointer<EventType extends PointerEvent<HTMLElement>, BarType extends Element>(
  event: Readonly<EventType>,
  bar: Readonly<BarType>,
) {
  const bounds = bar.getBoundingClientRect();
  return (
    Math.round(Math.min(1, Math.max(0, (event.clientX - bounds.left) / bounds.width)) * 1000) / 10
  );
}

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
}: GradientStopBarProps): React.JSX.Element {
  function handleKey<EventType extends KeyboardEvent<HTMLInputElement>>(
    event: Readonly<EventType>,
    stop: GradientStop,
  ) {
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
    <fieldset
      aria-label={label}
      className="relative h-10 cursor-copy touch-none rounded-ios-md shadow-ios-raised"
      style={{ background }}
      onPointerDown={function addStop<EventType extends React.PointerEvent<HTMLFieldSetElement>>(
        event: Readonly<EventType>,
      ) {
        if (event.target === event.currentTarget)
          onAdd(positionFromPointer(event, event.currentTarget));
      }}
    >
      {stops.map(function renderHandle(stop, index) {
        const isSelected = stop.id === selectedId;
        return (
          <input
            type="range"
            step="1"
            aria-label={stopLabel(index + 1)}
            min={0}
            max={100}
            value={stop.position}
            aria-valuetext={`${String(stop.position)}%`}
            onKeyDown={function moveWithKeys<
              EventType extends React.KeyboardEvent<HTMLInputElement>,
            >(event: Readonly<EventType>) {
              handleKey(event, stop);
            }}
            onChange={function changeValue(event: {
              readonly currentTarget: { readonly valueAsNumber: number };
            }) {
              const next = event.currentTarget.valueAsNumber;
              onMove(stop.id, next);
            }}
            key={stop.id}
            className={cn(
              "absolute top-1/2 h-12 w-5 -translate-1/2 cursor-grab rounded-ios-xs border-3 shadow-ios-raised outline-none focus-visible:ring-2 focus-visible:ring-ios-tint active:cursor-grabbing",
              isSelected ? "z-10 border-ios-tint" : "border-white",
            )}
            style={{ left: `${String(stop.position)}%`, backgroundColor: stop.color }}
            onFocus={function selectFocused() {
              onSelect(stop.id);
            }}
            onPointerDown={function startDrag<
              EventType extends React.PointerEvent<HTMLInputElement>,
            >(event: Readonly<EventType>) {
              event.currentTarget.setPointerCapture(event.pointerId);
              onSelect(stop.id);
            }}
            onPointerMove={function drag<EventType extends React.PointerEvent<HTMLInputElement>>(
              event: Readonly<EventType>,
            ) {
              const bar = event.currentTarget.parentElement;
              if (bar && event.currentTarget.hasPointerCapture(event.pointerId)) {
                onMove(stop.id, positionFromPointer(event, bar));
              }
            }}
          />
        );
      })}
    </fieldset>
  );
}
