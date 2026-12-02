"use client";

import { cn } from "@workspace/ui/lib/utils";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ScreenshotStudioMessageKey } from "./screenshot-studio-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolColorRow } from "../../../../../../components/tools/tool-color-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { gradientPresets } from "./studio-scene";

export type BackgroundStyle = "preset" | "solid" | "custom" | "transparent";

export interface CustomGradient {
  angle: number;
  colors: readonly [string, string];
}

const styleLabelKeys = {
  preset: "Gradient",
  solid: "Solid color",
  custom: "Custom gradient",
  transparent: "Transparent",
} as const satisfies Record<BackgroundStyle, ScreenshotStudioMessageKey>;

interface StudioBackgroundSectionProps {
  customGradient: CustomGradient;
  messages: ToolMessages<ScreenshotStudioMessageKey>;
  onCustomGradientChange: (gradient: CustomGradient) => void;
  onPresetChange: (presetIndex: number) => void;
  onSolidColorChange: (color: string) => void;
  onStyleChange: (style: BackgroundStyle) => void;
  presetIndex: number;
  solidColor: string;
  style: BackgroundStyle;
}

function formatDegrees(value: number) {
  return `${value}°`;
}

/** Picks a gradient preset, a solid color, a custom two-color gradient, or transparency. */
export function StudioBackgroundSection({
  customGradient,
  messages,
  onCustomGradientChange,
  onPresetChange,
  onSolidColorChange,
  onStyleChange,
  presetIndex,
  solidColor,
  style,
}: StudioBackgroundSectionProps) {
  return (
    <IosListSection className="px-0" header={messages.Background}>
      <ToolSelectRow
        label={messages.Style}
        value={style}
        options={(["preset", "solid", "custom", "transparent"] as const).map(
          function createOption(value) {
            return { value, label: messages[styleLabelKeys[value]] };
          },
        )}
        onChange={onStyleChange}
      />
      {style === "preset" ? (
        <li className="px-4 py-3">
          <div role="radiogroup" aria-label={messages.Gradient} className="grid grid-cols-8 gap-2">
            {gradientPresets.map(function renderPreset(preset, index) {
              const isSelected = index === presetIndex;
              return (
                <button
                  key={preset.colors.join("-")}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  aria-label={`${messages.Gradient} ${index + 1}`}
                  className={cn(
                    "aspect-square rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ios-tint",
                    isSelected && "ring-2 ring-ios-tint ring-offset-2 ring-offset-ios-grouped-cell",
                  )}
                  style={{
                    backgroundImage: `linear-gradient(${preset.angle}deg, ${preset.colors[0]}, ${preset.colors[1]})`,
                  }}
                  onClick={function selectPreset() {
                    onPresetChange(index);
                  }}
                />
              );
            })}
          </div>
        </li>
      ) : null}
      {style === "solid" ? (
        <ToolColorRow label={messages.Color} value={solidColor} onChange={onSolidColorChange} />
      ) : null}
      {style === "custom" ? (
        <>
          <ToolColorRow
            label={messages["Start color"]}
            value={customGradient.colors[0]}
            onChange={function changeStart(color) {
              onCustomGradientChange({
                ...customGradient,
                colors: [color, customGradient.colors[1]],
              });
            }}
          />
          <ToolColorRow
            label={messages["End color"]}
            value={customGradient.colors[1]}
            onChange={function changeEnd(color) {
              onCustomGradientChange({
                ...customGradient,
                colors: [customGradient.colors[0], color],
              });
            }}
          />
          <ToolSliderRow
            label={messages.Angle}
            min={0}
            max={360}
            step={5}
            value={customGradient.angle}
            formatValue={formatDegrees}
            onChange={function changeAngle(angle) {
              onCustomGradientChange({ ...customGradient, angle });
            }}
          />
        </>
      ) : null}
    </IosListSection>
  );
}
