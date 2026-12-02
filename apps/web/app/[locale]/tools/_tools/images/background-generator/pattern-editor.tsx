"use client";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { BackgroundGeneratorMessageKey } from "./background-generator-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolColorRow } from "../../../../../../components/tools/tool-color-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { formatDegrees } from "../generators-shared/format-units";
import { patternTypes, type PatternDesign, type PatternType } from "./background-design";

interface PatternEditorProps {
  messages: ToolMessages<BackgroundGeneratorMessageKey>;
  onChange: (pattern: PatternDesign) => void;
  pattern: PatternDesign;
}

const patternLabelKeys = {
  dots: "Dots",
  polka: "Polka",
  grid: "Grid",
  stripes: "Stripes",
  diagonal: "Diagonal",
  checks: "Checks",
  waves: "Waves",
  zigzag: "Zigzag",
  triangles: "Triangles",
  hexagons: "Hexagons",
} as const satisfies Record<PatternType, BackgroundGeneratorMessageKey>;

function formatPixels(value: number) {
  return `${value} px`;
}

/** The pattern's shape, colors, scale, line thickness, and rotation. */
export function PatternEditor({ messages, onChange, pattern }: PatternEditorProps) {
  return (
    <IosListSection className="px-0">
      <ToolSelectRow
        label={messages.Pattern}
        value={pattern.type}
        options={patternTypes.map(function createOption(value) {
          return { value, label: messages[patternLabelKeys[value]] };
        })}
        onChange={function changeType(type) {
          onChange({ ...pattern, type });
        }}
      />
      <ToolColorRow
        label={messages.Foreground}
        value={pattern.foreground}
        onChange={function changeForeground(foreground) {
          onChange({ ...pattern, foreground });
        }}
      />
      <ToolColorRow
        label={messages.Background}
        value={pattern.background}
        onChange={function changeBackground(background) {
          onChange({ ...pattern, background });
        }}
      />
      <ToolSliderRow
        label={messages.Scale}
        min={8}
        max={200}
        value={pattern.scale}
        formatValue={formatPixels}
        onChange={function changeScale(scale) {
          onChange({ ...pattern, scale });
        }}
      />
      <ToolSliderRow
        label={messages.Thickness}
        min={1}
        max={40}
        value={pattern.thickness}
        formatValue={formatPixels}
        onChange={function changeThickness(thickness) {
          onChange({ ...pattern, thickness });
        }}
      />
      <ToolSliderRow
        label={messages.Rotation}
        min={0}
        max={180}
        value={pattern.rotation}
        formatValue={formatDegrees}
        onChange={function changeRotation(rotation) {
          onChange({ ...pattern, rotation });
        }}
      />
    </IosListSection>
  );
}
