"use client";

import { cn } from "@workspace/ui/lib/utils";

import type { Point, Size } from "./geometry";
import type { TextLayer } from "./text-layers";

import { clamp } from "./geometry";
import { getArrowKeyDelta, startPointerDrag } from "./pointer-drag";

interface TextLayerBoxProps {
  /** The box's size as fractions of the image. */
  box: Size;
  isSelected: boolean;
  label: string;
  layer: TextLayer;
  onMove: (center: Point) => void;
  onSelect: () => void;
}

/** An invisible, draggable handle over a text layer drawn on a canvas beneath it. */
export function TextLayerBox({
  box,
  isSelected,
  label,
  layer,
  onMove,
  onSelect,
}: TextLayerBoxProps) {
  function moveTo(x: number, y: number) {
    onMove({ x: clamp(x, 0, 1), y: clamp(y, 0, 1) });
  }

  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={isSelected}
      className={cn(
        "absolute cursor-move touch-none rounded-ios-xs outline-none",
        isSelected
          ? "ring-2 ring-ios-tint ring-offset-1 ring-offset-white/60"
          : "hover:ring-1 hover:ring-white/80 focus-visible:ring-2 focus-visible:ring-ios-tint",
      )}
      style={{
        left: `${(layer.x - box.width / 2) * 100}%`,
        top: `${(layer.y - box.height / 2) * 100}%`,
        width: `${box.width * 100}%`,
        height: `${box.height * 100}%`,
        transform: `rotate(${layer.rotation}deg)`,
      }}
      onPointerDown={function startDraggingLayer(event) {
        event.stopPropagation();
        onSelect();
        const container = event.currentTarget.parentElement?.getBoundingClientRect();
        if (!container) return;
        const start = { x: layer.x, y: layer.y };
        startPointerDrag(event, {
          onMove(delta) {
            moveTo(start.x + delta.x / container.width, start.y + delta.y / container.height);
          },
        });
      }}
      onKeyDown={function moveWithKeys(event) {
        const delta = getArrowKeyDelta(event, 0.005);
        if (!delta) return;
        event.preventDefault();
        moveTo(layer.x + delta.x, layer.y + delta.y);
      }}
    />
  );
}
