"use client";
import type * as React from "react";
import type { PointerEvent as ReactPointerEvent } from "react";

interface CompareDividerProps {
  readonly label: string;
  readonly onChange: (position: number) => void;
  readonly position: number;
  readonly scale: number;
}

function clampPosition(value: number) {
  return Math.min(100, Math.max(0, value));
}

export function CompareDivider({
  label,
  onChange,
  position,
  scale,
}: CompareDividerProps): React.JSX.Element {
  function moveTo<EventType extends ReactPointerEvent<HTMLElement>>(event: Readonly<EventType>) {
    const layer = event.currentTarget.parentElement?.getBoundingClientRect();
    if (!layer || layer.width === 0) return;
    onChange(clampPosition(((event.clientX - layer.left) / layer.width) * 100));
  }

  return (
    <div
      className="absolute inset-y-0 z-10 flex -translate-x-1/2 cursor-ew-resize touch-none justify-center outline-none focus-within:[&>span:last-child]:ring-2 focus-within:[&>span:last-child]:ring-ios-tint"
      style={{ left: `${position}%`, width: 40 / scale }}
      onPointerDown={function startDragging<EventType extends React.PointerEvent<HTMLDivElement>>(
        event: Readonly<EventType>,
      ) {
        event.stopPropagation();
        event.currentTarget.setPointerCapture(event.pointerId);
        moveTo(event);
      }}
      onPointerMove={function drag<EventType extends React.PointerEvent<HTMLDivElement>>(
        event: Readonly<EventType>,
      ) {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) moveTo(event);
      }}
    >
      <input
        type="range"
        step="1"
        aria-label={label}
        min={0}
        max={100}
        value={Math.round(position)}
        onKeyDown={function moveWithKeys<EventType extends React.KeyboardEvent<HTMLInputElement>>(
          event: Readonly<EventType>,
        ) {
          const step = event.shiftKey ? 10 : 1;
          if (event.key === "ArrowLeft") onChange(clampPosition(position - step));
          else if (event.key === "ArrowRight") onChange(clampPosition(position + step));
          else if (event.key === "Home") onChange(0);
          else if (event.key === "End") onChange(100);
          else return;
          event.preventDefault();
        }}
        onChange={function changeValue(event: {
          readonly currentTarget: { readonly valueAsNumber: number };
        }) {
          const next = event.currentTarget.valueAsNumber;
          onChange(next);
        }}
        className="sr-only"
      />
      <span
        aria-hidden="true"
        className="h-full bg-white shadow-ios-raised"
        style={{ width: 2 / scale }}
      />
      <span
        aria-hidden="true"
        className="absolute top-1/2 size-9 -translate-y-1/2 rounded-full border-2 border-white bg-black/30 shadow-ios-raised backdrop-blur-sm"
        style={{ scale: String(1 / scale) }}
      />
    </div>
  );
}
