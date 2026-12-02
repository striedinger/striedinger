"use client";

import { Text } from "@workspace/ui/components/text";

interface SwatchStripProps {
  /** Hex colors, lightest or first first. */
  colors: readonly string[];
  label: string;
  onSelect: (hex: string) => void;
  /** Reads before each swatch's hex value for assistive technology, such as "Use". */
  selectLabel: string;
}

/** A labelled row of tappable color swatches that grow to fill the width. */
export function SwatchStrip({ colors, label, onSelect, selectLabel }: SwatchStripProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <Text as="h3" className="px-1 text-ios-footnote text-ios-secondary-label">
        {label}
      </Text>
      <div className="flex h-11 overflow-hidden rounded-ios-md shadow-ios-raised">
        {colors.map(function renderSwatch(hex, index) {
          return (
            <button
              key={`${String(index)}-${hex}`}
              type="button"
              title={hex}
              aria-label={`${selectLabel} ${hex}`}
              className="min-w-0 flex-1 outline-none focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-ios-tint focus-visible:ring-inset active:opacity-80"
              style={{ backgroundColor: hex }}
              onClick={function selectSwatch() {
                onSelect(hex);
              }}
            />
          );
        })}
      </div>
    </div>
  );
}
