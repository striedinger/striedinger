"use client";

import { RefreshIcon } from "@workspace/icons/refresh-icon";
import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { BorderRadiusMessageKey } from "./border-radius-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { CodeOutput } from "../shared/code-output";
import { ColorFieldRow } from "../shared/color-field-row";
import { downloadText } from "../shared/download-text";
import {
  createBlobPoints,
  createBlobRadii,
  createSmoothClosedPath,
  formatBlobSvg,
  formatBorderRadius,
  type CornerRadii,
  type Point,
} from "./border-radius";

interface BlobEditorProps {
  messages: ToolMessages<BorderRadiusMessageKey>;
}

const initialRadii: CornerRadii = {
  topLeft: { x: 63, y: 37 },
  topRight: { x: 37, y: 54 },
  bottomRight: { x: 70, y: 46 },
  bottomLeft: { x: 30, y: 63 },
};

const initialPoints: readonly Point[] = [
  { x: 186, y: 100 },
  { x: 150, y: 172 },
  { x: 72, y: 168 },
  { x: 20, y: 104 },
  { x: 58, y: 38 },
  { x: 132, y: 20 },
];

function formatPercent(value: number) {
  return `${String(Math.round(value * 100))}%`;
}

/** Random organic shapes as an eight-value border radius and as a smooth SVG path. */
export function BlobEditor({ messages }: BlobEditorProps) {
  const [radii, setRadii] = useState<CornerRadii>(initialRadii);
  const [complexity, setComplexity] = useState(0.6);
  const [color, setColor] = useState("#ff2d55");
  const [secondColor, setSecondColor] = useState("#ff9500");
  const [pointCount, setPointCount] = useState(6);
  const [randomness, setRandomness] = useState(0.5);
  const [points, setPoints] = useState<readonly Point[]>(initialPoints);
  const value = formatBorderRadius(radii, "%");
  const path = createSmoothClosedPath(points);
  const svg = formatBlobSvg(path, color);
  const background = `linear-gradient(135deg, ${color}, ${secondColor})`;

  function regeneratePoints(count: number, amount: number) {
    setPoints(createBlobPoints(count, amount, Math.random));
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="flex flex-col gap-6">
        <div className="flex min-h-80 items-center justify-center rounded-ios-xl bg-ios-grouped-cell p-10">
          <div
            role="img"
            aria-label={messages.Preview}
            className="size-56 transition-[border-radius] duration-500 ease-ios motion-reduce:transition-none"
            style={{ background, borderRadius: value }}
          />
        </div>
        <IosListSection
          className="px-0"
          footer={messages["Opposite radii add up to 100% so the shape stays smooth."]}
        >
          <ToolSliderRow
            label={messages.Complexity}
            min={0}
            max={1}
            step={0.05}
            value={complexity}
            formatValue={formatPercent}
            onChange={function changeComplexity(next) {
              setComplexity(next);
              setRadii(createBlobRadii(Math.random, next));
            }}
          />
          <ColorFieldRow label={messages.Color} value={color} onChange={setColor} />
          <ColorFieldRow
            label={messages["Second color"]}
            value={secondColor}
            onChange={setSecondColor}
          />
        </IosListSection>
        <button
          type="button"
          className={cn(iosChipButtonClassName, "gap-1.5 self-start [&_svg]:size-4")}
          onClick={function randomizeRadii() {
            setRadii(createBlobRadii(Math.random, complexity));
          }}
        >
          <RefreshIcon aria-hidden="true" />
          {messages.Randomize}
        </button>
        <CodeOutput
          heading="CSS"
          formatLabel={messages.Format}
          copyLabel={messages.Copy}
          copiedLabel={messages.Copied}
          options={[
            { id: "css", label: "CSS", value: `border-radius: ${value};` },
            { id: "tailwind", label: "Tailwind", value: `rounded-[${value.replaceAll(" ", "_")}]` },
          ]}
        />
      </div>
      <div className="flex flex-col gap-6">
        <div className="flex min-h-80 items-center justify-center rounded-ios-xl bg-ios-grouped-cell p-6">
          <svg
            viewBox="0 0 200 200"
            className="size-56"
            role="img"
            aria-label={messages["SVG blob"]}
          >
            <path d={path} fill={color} />
          </svg>
        </div>
        <IosListSection className="px-0" header={messages["SVG blob"]}>
          <ToolSliderRow
            label={messages.Points}
            min={3}
            max={12}
            value={pointCount}
            onChange={function changePointCount(count) {
              setPointCount(count);
              regeneratePoints(count, randomness);
            }}
          />
          <ToolSliderRow
            label={messages.Randomness}
            min={0}
            max={1}
            step={0.05}
            value={randomness}
            formatValue={formatPercent}
            onChange={function changeRandomness(amount) {
              setRandomness(amount);
              regeneratePoints(pointCount, amount);
            }}
          />
        </IosListSection>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={cn(iosChipButtonClassName, "gap-1.5 [&_svg]:size-4")}
            onClick={function randomizePoints() {
              regeneratePoints(pointCount, randomness);
            }}
          >
            <RefreshIcon aria-hidden="true" />
            {messages.Randomize}
          </button>
          <button
            type="button"
            className={iosChipButtonClassName}
            onClick={function saveSvg() {
              downloadText(svg, "blob.svg", "image/svg+xml");
            }}
          >
            {messages["Download SVG"]}
          </button>
        </div>
        <CodeOutput
          heading="SVG"
          formatLabel={messages.Format}
          copyLabel={messages.Copy}
          copiedLabel={messages.Copied}
          options={[{ id: "svg", label: "SVG", value: svg }]}
        />
      </div>
    </div>
  );
}
