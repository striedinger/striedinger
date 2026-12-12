"use client";
import type { OpentypeFont } from "opentype.js";
import type * as React from "react";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { getGlyphBox, getGlyphPathData } from "./glyph-path";
import { formatCodePoint } from "./inspect-font";

export interface GlyphDetailLabels {
  readonly advanceWidth: string;
  readonly bounds: string;
  readonly codePoints: string;
  readonly glyph: string;
  readonly index: string;
  readonly leftSideBearing: string;
  readonly name: string;
  readonly noCodePoint: string;
}

interface GlyphDetailProps {
  readonly font: OpentypeFont;
  readonly index: number;
  readonly labels: GlyphDetailLabels;
}

export function GlyphDetail<Props extends GlyphDetailProps>({
  font,
  index,
  labels,
}: Readonly<Props>): React.JSX.Element {
  const glyph = font.glyphs.get(index);
  const box = getGlyphBox(font, glyph);
  const bounds = glyph.getBoundingBox();
  const advance = glyph.advanceWidth ?? 0;
  const lineWidth = box.width / 200;
  const codePoints =
    glyph.unicodes.length > 0
      ? glyph.unicodes
          .map(function describe(codePoint) {
            return `${formatCodePoint(codePoint)} ${String.fromCodePoint(codePoint)}`;
          })
          .join(", ")
      : labels.noCodePoint;

  return (
    <div className="flex flex-col gap-4">
      <svg
        viewBox={`0 0 ${String(box.width)} ${String(box.height)}`}
        role="img"
        aria-label={labels.glyph}
        className="aspect-square w-full rounded-ios-xl bg-ios-grouped-cell p-4 text-ios-label"
      >
        <g className="text-ios-tint" stroke="currentColor" strokeWidth={lineWidth} fill="none">
          <line x1={0} x2={box.width} y1={font.ascender} y2={font.ascender} />
          <line x1={0} x2={box.width} y1={0} y2={0} strokeOpacity={0.4} />
          <line x1={0} x2={box.width} y1={box.height} y2={box.height} strokeOpacity={0.4} />
          <line x1={box.offsetX} x2={box.offsetX} y1={0} y2={box.height} strokeOpacity={0.6} />
          <line
            x1={box.offsetX + advance}
            x2={box.offsetX + advance}
            y1={0}
            y2={box.height}
            strokeOpacity={0.6}
          />
        </g>
        <path d={getGlyphPathData(font, glyph)} fill="currentColor" />
      </svg>
      <IosListSection className="px-0" header={labels.glyph}>
        <IosValueRow label={labels.name} value={glyph.name ?? "—"} monospaceValue />
        <IosValueRow label={labels.index} value={String(index)} />
        <IosValueRow label={labels.codePoints} value={codePoints} monospaceValue />
        <IosValueRow label={labels.advanceWidth} value={String(advance)} />
        <IosValueRow
          label={labels.leftSideBearing}
          value={String(glyph.leftSideBearing ?? bounds.x1)}
        />
        <IosValueRow
          label={labels.bounds}
          value={`${String(Math.round(bounds.x1))}, ${String(Math.round(bounds.y1))} → ${String(Math.round(bounds.x2))}, ${String(Math.round(bounds.y2))}`}
          monospaceValue
        />
      </IosListSection>
    </div>
  );
}
