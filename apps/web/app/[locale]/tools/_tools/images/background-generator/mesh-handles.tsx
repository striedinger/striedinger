"use client";

import { cn } from "@workspace/ui/lib/utils";

import type { MeshPoint } from "./background-design";

interface MeshHandlesProps {
  labelForPoint: (index: number) => string;
  onMove: (id: string, x: number, y: number) => void;
  onSelect: (id: string) => void;
  points: readonly MeshPoint[];
  selectedId: string | undefined;
}

function clampPercent(value: number) {
  return Math.min(100, Math.max(0, Math.round(value * 10) / 10));
}

/** Draggable handles over the preview, one per mesh color, movable with a pointer or the arrow keys. */
export function MeshHandles({
  labelForPoint,
  onMove,
  onSelect,
  points,
  selectedId,
}: MeshHandlesProps) {
  return (
    <div className="absolute inset-0">
      {points.map(function renderHandle(point, index) {
        return (
          <button
            key={point.id}
            type="button"
            aria-label={labelForPoint(index)}
            aria-pressed={point.id === selectedId}
            className={cn(
              "absolute size-7 -translate-x-1/2 -translate-y-1/2 cursor-grab touch-none rounded-full border-[3px] border-white shadow-ios-floating outline-none focus-visible:ring-4 focus-visible:ring-ios-tint/60 active:cursor-grabbing",
              point.id === selectedId && "ring-4 ring-white/60",
            )}
            style={{ left: `${point.x}%`, top: `${point.y}%`, backgroundColor: point.color }}
            onPointerDown={function startDrag(event) {
              event.currentTarget.setPointerCapture(event.pointerId);
              onSelect(point.id);
            }}
            onPointerMove={function drag(event) {
              if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
              const area = event.currentTarget.parentElement?.getBoundingClientRect();
              if (!area) return;
              onMove(
                point.id,
                clampPercent(((event.clientX - area.left) / area.width) * 100),
                clampPercent(((event.clientY - area.top) / area.height) * 100),
              );
            }}
            onKeyDown={function nudge(event) {
              const step = event.shiftKey ? 10 : 1;
              const offsets: Readonly<Record<string, readonly [number, number]>> = {
                ArrowLeft: [-step, 0],
                ArrowRight: [step, 0],
                ArrowUp: [0, -step],
                ArrowDown: [0, step],
              };
              const offset = offsets[event.key];
              if (!offset) return;
              event.preventDefault();
              onMove(
                point.id,
                clampPercent(point.x + offset[0]),
                clampPercent(point.y + offset[1]),
              );
            }}
            onClick={function selectPoint() {
              onSelect(point.id);
            }}
          />
        );
      })}
    </div>
  );
}
