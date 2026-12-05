"use client";

import { cn } from "@workspace/ui/lib/utils";

import { gridAnchors, type GridAnchor } from "../editing-kit/geometry";

interface AnchorGridPickerProps {
  label: string;
  labels: Readonly<Record<GridAnchor, string>>;
  onChange: (anchor: GridAnchor) => void;
  value: GridAnchor;
}

/** A three-by-three grid of buttons for one of nine positions. */
export function AnchorGridPicker({ label, labels, onChange, value }: AnchorGridPickerProps) {
  return (
    <div
      role="group"
      aria-label={label}
      className="grid size-28 grid-cols-3 gap-1 rounded-ios-md bg-ios-tertiary-fill p-1"
    >
      {gridAnchors.map(function renderAnchor(anchor) {
        const isSelected = anchor === value;
        return (
          <button
            key={anchor}
            type="button"
            aria-label={labels[anchor]}
            aria-pressed={isSelected}
            className="flex items-center justify-center rounded-ios-xs outline-none focus-visible:ring-2 focus-visible:ring-ios-tint"
            onClick={function selectAnchor() {
              onChange(anchor);
            }}
          >
            <span
              aria-hidden="true"
              className={cn(
                "size-3 rounded-full transition-colors motion-reduce:transition-none",
                isSelected ? "bg-ios-tint" : "bg-ios-secondary-label/40",
              )}
            />
          </button>
        );
      })}
    </div>
  );
}
