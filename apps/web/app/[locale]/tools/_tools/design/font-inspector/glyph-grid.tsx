"use client";
import type { OpentypeFont } from "opentype.js";
import type * as React from "react";

import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useRef, useState } from "react";

import { getGlyphBox, getGlyphPathData } from "./glyph-path";
import { formatCodePoint } from "./inspect-font";

interface GlyphGridProps {
  readonly font: OpentypeFont;
  readonly label: string;
  readonly onSelect: (index: number) => void;
  readonly selectedIndex: number;
}

const cellSize = 64;
const viewportHeight = 384;
const overscanRows = 2;

export function GlyphGrid<Props extends GlyphGridProps>({
  font,
  label,
  onSelect,
  selectedIndex,
}: Readonly<Props>): React.JSX.Element {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [columns, setColumns] = useState(6);
  const [scrollTop, setScrollTop] = useState(0);
  const glyphCount = font.glyphs.length;
  const rowCount = Math.ceil(glyphCount / columns);
  const firstRow = Math.max(0, Math.floor(scrollTop / cellSize) - overscanRows);
  const lastRow = Math.min(
    rowCount - 1,
    Math.ceil((scrollTop + viewportHeight) / cellSize) + overscanRows,
  );
  const visibleIndexes: number[] = [];
  for (let row = firstRow; row <= lastRow; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const index = row * columns + column;
      if (index < glyphCount) visibleIndexes.push(index);
    }
  }

  useEffect(function observeWidth(): (() => void) | undefined {
    const element = scrollRef.current;
    if (!element) return undefined;
    const observer = new ResizeObserver(function updateColumns<Item extends ResizeObserverEntry>(
      entries: readonly Readonly<Item>[],
    ) {
      const width = entries[0]?.contentRect.width ?? cellSize;
      setColumns(Math.max(1, Math.floor(width / cellSize)));
    });
    observer.observe(element);
    return function stopObserving() {
      observer.disconnect();
    };
  }, []);

  return (
    <section
      ref={scrollRef}

      aria-label={label}

      className="relative h-96 overflow-y-auto overscroll-contain rounded-ios-xl bg-ios-grouped-cell"
      onScroll={function trackScroll<EventType extends React.UIEvent<HTMLElement>>(
        event: Readonly<EventType>,
      ) {
        setScrollTop(event.currentTarget.scrollTop);
      }}
    >
      <div className="relative" style={{ height: rowCount * cellSize }}>
        {visibleIndexes.map(function renderGlyph(index) {
          const glyph = font.glyphs.get(index);
          const box = getGlyphBox(font, glyph);
          const isSelected = index === selectedIndex;
          const codePoint = glyph.unicode;
          return (
            <button
              key={index}
              type="button"

              aria-pressed={isSelected}
              title={codePoint === undefined ? `#${String(index)}` : formatCodePoint(codePoint)}
              aria-label={`${glyph.name ?? `#${String(index)}`}${codePoint === undefined ? "" : ` ${formatCodePoint(codePoint)}`}`}
              className={cn(
                "absolute flex flex-col items-center justify-center p-1.5 text-ios-label outline-none focus-visible:ring-2 focus-visible:ring-ios-tint focus-visible:ring-inset",
                isSelected ? "bg-ios-tint/15" : "active:bg-ios-fill",
              )}
              style={{
                width: cellSize,
                height: cellSize,
                left: (index % columns) * cellSize,
                top: Math.floor(index / columns) * cellSize,
              }}
              onClick={function selectGlyph() {
                onSelect(index);
              }}
            >
              <svg
                viewBox={`0 0 ${String(box.width)} ${String(box.height)}`}
                className="size-full"
                aria-hidden="true"
              >
                <path d={getGlyphPathData(font, glyph)} fill="currentColor" />
              </svg>
            </button>
          );
        })}
      </div>
    </section>
  );
}
