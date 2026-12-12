"use client";
import type * as React from "react";
import type { KeyboardEvent, PointerEvent, ReactNode } from "react";

import { cn } from "@workspace/ui/lib/utils";
import { useRef } from "react";

import type { ClipPositionStore } from "./clip-position-store";

import { formatTime } from "./format-time";
import { LiveScrubberPlayhead } from "./live-scrubber-playhead";
import { ScrubberPlayhead } from "./scrubber-playhead";

export interface TimeRange {
  readonly end: number;
  readonly start: number;
}

interface TimeRangeScrubberProps {
  readonly children?: ReactNode;
  readonly className?: string;
  readonly duration: number;
  readonly endLabel: string;
  readonly minimumLength?: number;
  readonly onChange: (range: TimeRange) => void;
  readonly onSeek?: (time: number) => void;
  readonly playhead?: number | null | ClipPositionStore;
  readonly range: TimeRange;
  readonly startLabel: string;
}

type DragTarget = "start" | "end" | "seek";

export function TimeRangeScrubber<InputProps extends TimeRangeScrubberProps>({
  children,
  className,
  duration,
  endLabel,
  minimumLength = 0.1,
  onChange,
  onSeek,
  playhead = null,
  range,
  startLabel,
}: Readonly<InputProps>): React.JSX.Element {
  const trackRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragTarget | null>(null);
  const safeDuration = Math.max(duration, 0.001);
  const startPercent = (range.start / safeDuration) * 100;
  const endPercent = (range.end / safeDuration) * 100;

  function timeAt(clientX: number) {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return 0;
    return Math.min(duration, Math.max(0, ((clientX - rect.left) / rect.width) * duration));
  }

  function moveHandle(target: "start" | "end", time: number) {
    const length = Math.min(minimumLength, duration);
    if (target === "start") {
      onChange({ end: range.end, start: Math.min(Math.max(0, time), range.end - length) });
    } else {
      onChange({
        end: Math.max(Math.min(duration, time), range.start + length),
        start: range.start,
      });
    }
  }

  function handlePointerDown<EventType extends PointerEvent<HTMLElement>>(
    target: DragTarget,
    event: Readonly<EventType>,
  ) {
    event.preventDefault();
    event.stopPropagation();
    dragRef.current = target;
    trackRef.current?.setPointerCapture(event.pointerId);
    if (target === "seek") onSeek?.(timeAt(event.clientX));
  }

  function handlePointerMove<EventType extends PointerEvent<HTMLDivElement>>(
    event: Readonly<EventType>,
  ) {
    const target = dragRef.current;
    if (!target) return;
    const time = timeAt(event.clientX);
    if (target === "seek") onSeek?.(time);
    else moveHandle(target, time);
  }

  function handleKeyDown<EventType extends KeyboardEvent<HTMLElement>>(
    target: "start" | "end",
    event: Readonly<EventType>,
  ) {
    const step = event.shiftKey ? 1 : 0.1;
    const current = target === "start" ? range.start : range.end;
    const nextTime =
      event.key === "ArrowLeft" || event.key === "ArrowDown"
        ? current - step
        : event.key === "ArrowRight" || event.key === "ArrowUp"
          ? current + step
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? duration
              : null;
    if (nextTime === null) return;
    event.preventDefault();
    moveHandle(target, nextTime);
  }

  function renderHandle(target: "start" | "end") {
    const value = target === "start" ? range.start : range.end;
    return (
      <span
        className={cn(
          "absolute inset-y-0 z-20 flex w-4 cursor-ew-resize touch-none items-center justify-center bg-ios-yellow outline-none focus-within:ring-2 focus-within:ring-ios-tint",
          target === "start" ? "-translate-x-full rounded-l-ios-sm" : "rounded-r-ios-sm",
        )}
        style={{ left: `${target === "start" ? startPercent : endPercent}%` }}
        onPointerDown={function startDrag<EventType extends React.PointerEvent<HTMLSpanElement>>(
          event: Readonly<EventType>,
        ) {
          handlePointerDown(target, event);
        }}
      >
        <input
          type="range"
          step="0.1"
          aria-label={target === "start" ? startLabel : endLabel}
          min={0}
          max={Math.round(duration * 10) / 10}
          value={Math.round(value * 10) / 10}
          aria-valuetext={formatTime(value)}
          onKeyDown={function moveWithKeys<EventType extends React.KeyboardEvent<HTMLInputElement>>(
            event: Readonly<EventType>,
          ) {
            handleKeyDown(target, event);
          }}
          onChange={function changeValue(event: {
            readonly currentTarget: { readonly valueAsNumber: number };
          }) {
            const next = event.currentTarget.valueAsNumber;
            moveHandle(target, next);
          }}
          className="sr-only"
        />
        <span aria-hidden="true" className="h-5 w-0.5 rounded-full bg-black/50" />
      </span>
    );
  }

  return (
    <div className={cn("px-4", className)}>
      <div
        ref={trackRef}
        className="relative h-16 touch-none overflow-visible rounded-ios-sm bg-ios-tertiary-fill select-none"
        onPointerDown={function seek<EventType extends React.PointerEvent<HTMLDivElement>>(
          event: Readonly<EventType>,
        ) {
          handlePointerDown("seek", event);
        }}
        onPointerMove={handlePointerMove}
        onPointerUp={function endDrag() {
          dragRef.current = null;
        }}
        onPointerCancel={function cancelDrag() {
          dragRef.current = null;
        }}
      >
        <div className="absolute inset-0 overflow-hidden rounded-ios-sm">{children}</div>
        <div
          aria-hidden="true"
          className="absolute inset-y-0 left-0 bg-ios-grouped-background/70"
          style={{ width: `${startPercent}%` }}
        />
        <div
          aria-hidden="true"
          className="absolute inset-y-0 right-0 bg-ios-grouped-background/70"
          style={{ width: `${100 - endPercent}%` }}
        />
        <div
          aria-hidden="true"
          className="absolute inset-y-0 border-y-4 border-ios-yellow"
          style={{ left: `${startPercent}%`, right: `${100 - endPercent}%` }}
        />
        {playhead === null ? null : typeof playhead === "number" ? (
          <ScrubberPlayhead duration={duration} time={playhead} />
        ) : (
          <LiveScrubberPlayhead duration={duration} store={playhead} />
        )}
        {renderHandle("start")}
        {renderHandle("end")}
      </div>
    </div>
  );
}
