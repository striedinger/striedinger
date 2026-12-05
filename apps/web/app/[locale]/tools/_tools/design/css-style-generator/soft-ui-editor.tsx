"use client";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { CssStyleGeneratorMessageKey } from "./css-style-generator-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { CodeOutput } from "../shared/code-output";
import { ColorFieldRow } from "../shared/color-field-row";
import {
  formatSoftUiCss,
  formatSoftUiTailwind,
  getSoftUiDeclarations,
  lightSources,
  softShapes,
  type LightSource,
  type SoftShape,
  type SoftUiOptions,
} from "./css-styles";

interface SoftUiEditorProps {
  messages: ToolMessages<CssStyleGeneratorMessageKey>;
}

const shapeLabels = {
  flat: "Flat",
  concave: "Concave",
  convex: "Convex",
  pressed: "Pressed",
} as const satisfies Record<SoftShape, CssStyleGeneratorMessageKey>;

const lightLabels = {
  "top-left": "Top left",
  "top-right": "Top right",
  "bottom-right": "Bottom right",
  "bottom-left": "Bottom left",
} as const satisfies Record<LightSource, CssStyleGeneratorMessageKey>;

function formatPixels(value: number) {
  return `${String(value)}px`;
}

function formatIntensity(value: number) {
  return value.toFixed(2);
}

/** Soft UI (neumorphism): a surface extruded from or pressed into its background. */
export function SoftUiEditor({ messages }: SoftUiEditorProps) {
  const [options, setOptions] = useState<SoftUiOptions>({
    blur: 40,
    color: "#e0e5ec",
    distance: 18,
    intensity: 0.15,
    lightSource: "top-left",
    radius: 40,
    shape: "flat",
  });
  const [size, setSize] = useState(200);
  const declarations = getSoftUiDeclarations(options);

  function update(changes: Partial<SoftUiOptions>) {
    setOptions({ ...options, ...changes });
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="flex flex-col gap-6">
        <div
          role="img"
          aria-label={messages.Preview}
          className="flex min-h-80 items-center justify-center overflow-hidden rounded-ios-xl p-10"
          style={{ backgroundColor: options.color }}
        >
          <div style={{ width: size, height: size, ...declarations }} />
        </div>
        <CodeOutput
          heading="CSS"
          formatLabel={messages.Format}
          copyLabel={messages.Copy}
          copiedLabel={messages.Copied}
          options={[
            { id: "css", label: "CSS", value: formatSoftUiCss(options) },
            { id: "tailwind", label: "Tailwind", value: formatSoftUiTailwind(options) },
          ]}
        />
      </div>
      <div className="flex flex-col gap-6">
        <IosSegmentedControl
          label={messages.Shape}
          value={options.shape}
          options={softShapes.map(function createOption(shape) {
            return { value: shape, label: messages[shapeLabels[shape]] };
          })}
          onChange={function changeShape(shape) {
            update({ shape });
          }}
        />
        <IosListSection className="px-0">
          <ColorFieldRow
            label={messages.Color}
            value={options.color}
            onChange={function changeColor(color) {
              update({ color: color.slice(0, 7) });
            }}
          />
          <ToolSelectRow
            label={messages["Light source"]}
            value={options.lightSource}
            options={lightSources.map(function createOption(source) {
              return { value: source, label: messages[lightLabels[source]] };
            })}
            onChange={function changeLight(lightSource) {
              update({ lightSource });
            }}
          />
          <ToolSliderRow
            label={messages.Size}
            min={60}
            max={300}
            value={size}
            formatValue={formatPixels}
            onChange={setSize}
          />
          <ToolSliderRow
            label={messages["Corner radius"]}
            min={0}
            max={150}
            value={options.radius}
            formatValue={formatPixels}
            onChange={function changeRadius(radius) {
              update({ radius });
            }}
          />
          <ToolSliderRow
            label={messages.Distance}
            min={1}
            max={50}
            value={options.distance}
            formatValue={formatPixels}
            onChange={function changeDistance(distance) {
              update({ distance, blur: distance * 2 });
            }}
          />
          <ToolSliderRow
            label={messages.Intensity}
            min={0.01}
            max={0.6}
            step={0.01}
            value={options.intensity}
            formatValue={formatIntensity}
            onChange={function changeIntensity(intensity) {
              update({ intensity });
            }}
          />
          <ToolSliderRow
            label={messages.Blur}
            min={0}
            max={100}
            value={options.blur}
            formatValue={formatPixels}
            onChange={function changeBlur(blur) {
              update({ blur });
            }}
          />
        </IosListSection>
      </div>
    </div>
  );
}
