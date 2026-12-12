"use client";
import type * as React from "react";
import type { KeyboardEvent, PointerEvent } from "react";

import { cn } from "@workspace/ui/lib/utils";
import { useRef, useState } from "react";

interface PodcastSliderProps {
  readonly className?: string;
  readonly keyboardStep: number;
  readonly label: string;
  readonly max: number;
  readonly onChange?: (value: number) => void;
  readonly onCommit: (value: number) => void;
  readonly onDragChange?: (value: number | null) => void;
  readonly value: number;
  readonly valueText: string;
}

export function PodcastSlider({
  className,
  keyboardStep,
  label,
  max,
  onChange,
  onCommit,
  onDragChange,
  value,
  valueText,
}: PodcastSliderProps): React.JSX.Element {
  const trackRef = useRef<HTMLDivElement>(null);
  const [dragValue, setDragValue] = useState<number | null>(null);
  const displayedValue = dragValue ?? value;
  const ratio = max > 0 ? Math.min(1, Math.max(0, displayedValue / max)) : 0;

  function readPointerValue<EventType extends PointerEvent<HTMLDivElement>>(
    event: Readonly<EventType>,
  ) {
    const bounds = trackRef.current?.getBoundingClientRect();
    if (!bounds || bounds.width === 0) return displayedValue;
    return (Math.min(bounds.width, Math.max(0, event.clientX - bounds.left)) / bounds.width) * max;
  }

  function updateDrag(nextValue: number | null) {
    setDragValue(nextValue);
    onDragChange?.(nextValue);
    if (nextValue !== null) onChange?.(nextValue);
  }

  function handleKeyDown<EventType extends KeyboardEvent<HTMLInputElement>>(
    event: Readonly<EventType>,
  ) {
    const deltas: Record<string, number> = {
      ArrowLeft: -keyboardStep,
      ArrowDown: -keyboardStep,
      ArrowRight: keyboardStep,
      ArrowUp: keyboardStep,
      PageDown: -keyboardStep * 4,
      PageUp: keyboardStep * 4,
    };
    let nextValue: number | null = null;
    if (event.key in deltas) nextValue = value + (deltas[event.key] ?? 0);
    if (event.key === "Home") nextValue = 0;
    if (event.key === "End") nextValue = max;
    if (nextValue === null) return;
    event.preventDefault();
    const clampedValue = Math.min(max, Math.max(0, nextValue));
    onChange?.(clampedValue);
    onCommit(clampedValue);
  }

  return (
    <div
      data-base-ui-swipe-ignore=""
      data-dragging={dragValue !== null || undefined}
      className={cn(
        "group/slider relative flex h-7 cursor-pointer touch-none items-center outline-none select-none",
        className,
      )}
      onPointerDown={function startDrag<EventType extends React.PointerEvent<HTMLDivElement>>(
        event: Readonly<EventType>,
      ) {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        updateDrag(readPointerValue(event));
      }}
      onPointerMove={function continueDrag<EventType extends React.PointerEvent<HTMLDivElement>>(
        event: Readonly<EventType>,
      ) {
        if (dragValue === null) return;
        updateDrag(readPointerValue(event));
      }}
      onPointerUp={function finishDrag<EventType extends React.PointerEvent<HTMLDivElement>>(
        event: Readonly<EventType>,
      ) {
        if (dragValue === null) return;
        const committedValue = readPointerValue(event);
        updateDrag(null);
        onCommit(committedValue);
      }}
      onPointerCancel={function cancelDrag() {
        updateDrag(null);
      }}
    >
      <input
        type="range"
        step="1"
        aria-label={label}
        min={0}
        max={Math.round(max)}
        value={Math.round(displayedValue)}
        aria-valuetext={valueText}
        onKeyDown={handleKeyDown}
        onChange={function changeValue(event: {
          readonly currentTarget: { readonly valueAsNumber: number };
        }) {
          const next = event.currentTarget.valueAsNumber;
          onChange?.(next);
          onCommit(next);
        }}
        className="sr-only"
      />
      <div
        ref={trackRef}
        className="relative h-1.25 w-full overflow-hidden rounded-full bg-white/25 transition-[height] duration-200 group-focus-visible/slider:ring-2 group-focus-visible/slider:ring-white/60 group-data-dragging/slider:h-2.25 motion-reduce:transition-none"
      >
        <div
          className="absolute inset-y-0 left-0 rounded-full bg-white/80 group-data-dragging/slider:bg-white"
          style={{ width: `${ratio * 100}%` }}
        />
      </div>
    </div>
  );
}
