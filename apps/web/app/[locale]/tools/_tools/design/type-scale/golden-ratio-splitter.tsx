"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { TypeScaleMessageKey } from "./type-scale-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolCopyValueRow } from "../../../../../../components/tools/tool-copy-value-row";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { roundTo } from "../shared/color";
import { goldenRatio, splitGoldenRatio } from "./type-scale";

interface GoldenRatioSplitterProps {
  readonly messages: ToolMessages<TypeScaleMessageKey>;
}

const rectangleWidth = 323.6;
const rectangleHeight = 200;

function createGoldenSquares() {
  const squares: { readonly size: number; readonly x: number; readonly y: number }[] = [];
  let x = 0;
  let y = 0;
  let width = rectangleWidth;
  let height = rectangleHeight;
  for (let index = 0; index < 8; index += 1) {
    const side = Math.min(width, height);
    const direction = index % 4;
    if (direction === 0) {
      squares.push({ x, y, size: side });
      x += side;
      width -= side;
    } else if (direction === 1) {
      squares.push({ x, y, size: side });
      y += side;
      height -= side;
    } else if (direction === 2) {
      squares.push({ x: x + width - side, y, size: side });
      width -= side;
    } else {
      squares.push({ x, y: y + height - side, size: side });
      height -= side;
    }
  }
  return squares;
}

const goldenSquares = createGoldenSquares();

function formatPixels(value: number) {
  return `${String(roundTo(value, 2))}px`;
}

export function GoldenRatioSplitter({ messages }: GoldenRatioSplitterProps): React.JSX.Element {
  const [size, setSize] = useState(100);
  const validSize = Number.isFinite(size) && size > 0 ? size : 0;
  const split = splitGoldenRatio(validSize);

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="flex flex-col gap-6">
        <IosListSection
          className="px-0"
          footer={
            messages["The major and minor parts add up to the size, and their ratio is φ ≈ 1.618."]
          }
        >
          <ToolNumberRow label={messages.Size} unit="px" min={0} value={size} onChange={setSize} />
        </IosListSection>
        <IosListSection className="px-0">
          <ToolCopyValueRow
            label={messages["Larger (× φ)"]}
            value={formatPixels(split.larger)}
            copyLabel={messages.Copy}
            copiedLabel={messages.Copied}
          />
          <ToolCopyValueRow
            label={messages["Major part (÷ φ)"]}
            value={formatPixels(split.major)}
            copyLabel={messages.Copy}
            copiedLabel={messages.Copied}
          />
          <ToolCopyValueRow
            label={messages["Minor part"]}
            value={formatPixels(split.minor)}
            copyLabel={messages.Copy}
            copiedLabel={messages.Copied}
          />
        </IosListSection>
        <IosListSection className="px-0" header={messages["Golden sequence"]}>
          {split.sequence.map(function renderTerm(term: {
            readonly power: number;
            readonly value: number;
          }) {
            return (
              <ToolCopyValueRow
                key={term.power}
                label={`φ^${String(term.power)}`}
                value={formatPixels(term.value)}
                copyLabel={messages.Copy}
                copiedLabel={messages.Copied}
              />
            );
          })}
        </IosListSection>
      </div>
      <figure className="flex flex-col gap-2">
        <svg
          viewBox={`0 0 ${String(rectangleWidth)} ${String(rectangleHeight)}`}
          role="img"
          aria-label={messages["Golden rectangle"]}
          className="w-full overflow-visible rounded-ios-xl bg-ios-grouped-cell text-ios-tint"
        >
          {goldenSquares.map(function renderSquare(square, index) {
            return (
              <rect
                key={`${String(square.x)}-${String(square.y)}`}
                x={square.x}
                y={square.y}
                width={square.size}
                height={square.size}
                fill="currentColor"
                fillOpacity={0.08 + index * 0.08}
                stroke="currentColor"
                strokeWidth={1}
              />
            );
          })}
        </svg>
        <figcaption className="px-5 text-ios-footnote text-ios-secondary-label">
          {`${messages["Golden rectangle"]} · ${formatPixels(validSize * goldenRatio)} × ${formatPixels(validSize)}`}
        </figcaption>
      </figure>
    </div>
  );
}
