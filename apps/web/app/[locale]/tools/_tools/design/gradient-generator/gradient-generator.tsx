"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { GradientGeneratorMessageKey } from "./gradient-generator-messages";

import {
  iosChipButtonClassName,
  iosFilledButtonClassName,
} from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { ownKeys } from "../../../../../../lib/values";
import { CodeOutput } from "../shared/code-output";
import { formatHex, parseColor } from "../shared/color";
import { ColorFieldRow } from "../shared/color-field-row";
import {
  createCanvasStops,
  formatGradient,
  formatGradientCss,
  formatGradientTailwind,
  gradientPresets,
  gradientTypes,
  hueMethods,
  interpolateColor,
  radialExtents,
  radialShapes,
  sortStops,
  type Gradient,
  type GradientPresetId,
  type GradientType,
  type HueMethod,
  type InterpolationSpace,
  type RadialExtent,
  type RadialShape,
} from "./gradient";
import { GradientStopBar } from "./gradient-stop-bar";
import { renderGradientPng } from "./render-gradient-png";

interface GradientGeneratorProps {
  readonly messages: ToolMessages<GradientGeneratorMessageKey>;
}

const typeLabels = {
  linear: "Linear",
  radial: "Radial",
  conic: "Conic",
} as const satisfies Record<GradientType, GradientGeneratorMessageKey>;

const shapeLabels = {
  ellipse: "Ellipse",
  circle: "Circle",
} as const satisfies Record<RadialShape, GradientGeneratorMessageKey>;

const extentLabels = {
  "farthest-corner": "Farthest corner",
  "farthest-side": "Farthest side",
  "closest-corner": "Closest corner",
  "closest-side": "Closest side",
} as const satisfies Record<RadialExtent, GradientGeneratorMessageKey>;

const hueMethodLabels = {
  shorter: "Shorter",
  longer: "Longer",
  increasing: "Increasing",
  decreasing: "Decreasing",
} as const satisfies Record<HueMethod, GradientGeneratorMessageKey>;

const spaceLabels = {
  srgb: "sRGB",
  oklab: "OKLab",
  oklch: "OKLCH",
} as const satisfies Record<InterpolationSpace, string>;

const presetLabels = {
  sunset: "Sunset",
  ocean: "Ocean",
  aurora: "Aurora",
  peach: "Peach",
  forest: "Forest",
  candy: "Candy",
  midnight: "Midnight",
  rainbow: "Rainbow",
  stripes: "Stripes",
} as const satisfies Record<GradientPresetId, GradientGeneratorMessageKey>;

const initialGradient: Gradient = {
  type: "linear",
  angle: 120,
  centerX: 50,
  centerY: 50,
  extent: "farthest-corner",
  shape: "ellipse",
  space: "oklab",
  hueMethod: "shorter",
  repeating: false,
  stops: [
    { id: "stop-1", color: "#5856d6", position: 0 },
    { id: "stop-2", color: "#ff2d55", position: 55 },
    { id: "stop-3", color: "#ffcc00", position: 100 },
  ],
};

function formatDegrees(value: number) {
  return `${String(value)}°`;
}

function formatPercent(value: number) {
  return `${String(value)}%`;
}

export function GradientGenerator({ messages }: GradientGeneratorProps): React.JSX.Element {
  const [gradient, setGradient] = useState<Gradient>(initialGradient);
  const [selectedId, setSelectedId] = useState("stop-1");
  const [exportWidth, setExportWidth] = useState(1920);
  const [exportHeight, setExportHeight] = useState(1080);
  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState(false);
  const selectedStop =
    gradient.stops.find(function isSelected(stop) {
      return stop.id === selectedId;
    }) ?? gradient.stops[0];
  const barGradient = formatGradient({ ...gradient, type: "linear", angle: 90, repeating: false });
  const css = formatGradientCss(gradient);

  function update(changes: Partial<Gradient>) {
    setGradient({ ...gradient, ...changes });
  }

  function updateStop(
    id: string,
    changes: { readonly color?: string; readonly position?: number },
  ) {
    update({
      stops: gradient.stops.map(function changeStop(stop) {
        return stop.id === id ? { ...stop, ...changes } : stop;
      }),
    });
  }

  function addStop(position: number) {
    const sorted = sortStops(gradient.stops);
    const after = sorted.find(function isAfter(stop: {
      readonly id: string;
      readonly color: string;
      readonly position: number;
    }) {
      return stop.position >= position;
    });
    const before = sorted.findLast(function isBefore(stop: {
      readonly id: string;
      readonly color: string;
      readonly position: number;
    }) {
      return stop.position <= position;
    });
    const fallback = parseColor("#ffffff") ?? { r: 1, g: 1, b: 1, alpha: 1 };
    const beforeColor = parseColor(before?.color ?? after?.color ?? "#fff") ?? fallback;
    const afterColor = parseColor(after?.color ?? before?.color ?? "#fff") ?? fallback;
    const span = (after?.position ?? 100) - (before?.position ?? 0);
    const amount = span > 0 ? (position - (before?.position ?? 0)) / span : 0;
    const id = `stop-${crypto.randomUUID()}`;
    const color = formatHex(
      interpolateColor(beforeColor, afterColor, amount, gradient.space, gradient.hueMethod),
    );
    update({ stops: [...gradient.stops, { id, color, position }] });
    setSelectedId(id);
  }

  function removeStop(id: string) {
    if (gradient.stops.length <= 2) return;
    const remaining = gradient.stops.filter(function isKept(stop) {
      return stop.id !== id;
    });
    update({ stops: remaining });
    setSelectedId(remaining[0]?.id ?? "");
  }

  async function exportPng() {
    setIsExporting(true);
    setExportError(false);
    try {
      const width = Math.min(8192, Math.max(1, Math.round(exportWidth)));
      const height = Math.min(8192, Math.max(1, Math.round(exportHeight)));
      const blob = await renderGradientPng(gradient, width, height);
      downloadBlob(blob, `gradient-${String(width)}x${String(height)}.png`);
    } catch {
      setExportError(true);
    } finally {
      setIsExporting(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="flex flex-col gap-6">
        <figure
          aria-label={messages.Preview}
          className="aspect-video w-full rounded-ios-xl shadow-ios-raised"
          style={{ backgroundImage: formatGradient(gradient) }}
        />
        <section className="flex flex-col gap-3" aria-label={messages["Color stops"]}>
          <Text
            as="h2"
            className="px-5 text-ios-subheadline font-semibold text-ios-secondary-label"
          >
            {messages["Color stops"]}
          </Text>
          <div className="px-2.5">
            <GradientStopBar
              label={messages["Color stops"]}
              background={barGradient}
              stops={gradient.stops}
              selectedId={selectedStop?.id ?? ""}
              stopLabel={function describeStop(index) {
                return formatMessage(messages["Stop {index}"], { index });
              }}
              onSelect={setSelectedId}
              onAdd={addStop}
              onRemove={removeStop}
              onMove={function moveStop(id, position) {
                updateStop(id, { position });
              }}
            />
          </div>
          <Text className="px-5 text-ios-footnote text-ios-secondary-label">
            {
              messages[
                "Tap the bar to add a stop. Drag stops or use the arrow keys to move them, and press Delete to remove one."
              ]
            }
          </Text>
        </section>
        {selectedStop ? (
          <IosListSection
            className="px-0"
            header={formatMessage(messages["Stop {index}"], {
              index:
                gradient.stops.findIndex(function isSelected(stop) {
                  return stop.id === selectedStop.id;
                }) + 1,
            })}
          >
            <ColorFieldRow
              label={messages.Color}
              value={selectedStop.color}
              onChange={function changeColor(color) {
                updateStop(selectedStop.id, { color });
              }}
            />
            <ToolSliderRow
              label={messages.Position}
              min={0}
              max={100}
              step={0.5}
              value={selectedStop.position}
              formatValue={formatPercent}
              onChange={function changePosition(position) {
                updateStop(selectedStop.id, { position });
              }}
            />
            <li className="flex px-4 py-2">
              <button
                type="button"
                disabled={gradient.stops.length <= 2}
                className={cn(iosChipButtonClassName, "text-ios-red")}
                onClick={function removeSelected() {
                  removeStop(selectedStop.id);
                }}
              >
                {messages.Remove}
              </button>
            </li>
          </IosListSection>
        ) : null}
        <section className="flex flex-col gap-2" aria-label={messages.Presets}>
          <Text
            as="h2"
            className="px-5 text-ios-subheadline font-semibold text-ios-secondary-label"
          >
            {messages.Presets}
          </Text>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
            {gradientPresets.map(function renderPreset(preset) {
              return (
                <button
                  key={preset.id}
                  type="button"
                  className="flex flex-col items-center gap-1 rounded-ios-md outline-none focus-visible:ring-2 focus-visible:ring-ios-tint active:opacity-70"
                  onClick={function applyPreset() {
                    setGradient(preset.gradient);
                    setSelectedId(preset.gradient.stops[0].id);
                  }}
                >
                  <span
                    aria-hidden="true"
                    className="aspect-square w-full rounded-ios-md shadow-ios-raised"
                    style={{ backgroundImage: formatGradient(preset.gradient) }}
                  />
                  <Text as="span" className="text-ios-caption1 text-ios-secondary-label">
                    {messages[presetLabels[preset.id]]}
                  </Text>
                </button>
              );
            })}
          </div>
        </section>
      </div>
      <div className="flex flex-col gap-6">
        <IosSegmentedControl
          label={messages.Type}
          value={gradient.type}
          options={gradientTypes.map(function createOption(type) {
            return { value: type, label: messages[typeLabels[type]] };
          })}
          onChange={function changeType(type) {
            update({ type });
          }}
        />
        <IosListSection className="px-0">
          {gradient.type === "radial" ? (
            <>
              <ToolSelectRow
                label={messages.Shape}
                value={gradient.shape}
                options={radialShapes.map(function createOption(shape) {
                  return { value: shape, label: messages[shapeLabels[shape]] };
                })}
                onChange={function changeShape(shape) {
                  update({ shape });
                }}
              />
              <ToolSelectRow
                label={messages.Extent}
                value={gradient.extent}
                options={radialExtents.map(function createOption(extent) {
                  return { value: extent, label: messages[extentLabels[extent]] };
                })}
                onChange={function changeExtent(extent) {
                  update({ extent });
                }}
              />
            </>
          ) : (
            <ToolSliderRow
              label={gradient.type === "conic" ? messages["Start angle"] : messages.Angle}
              min={0}
              max={360}
              value={gradient.angle}
              formatValue={formatDegrees}
              onChange={function changeAngle(angle) {
                update({ angle });
              }}
            />
          )}
          {gradient.type === "linear" ? null : (
            <>
              <ToolSliderRow
                label={messages["Center X"]}
                min={0}
                max={100}
                value={gradient.centerX}
                formatValue={formatPercent}
                onChange={function changeCenterX(centerX) {
                  update({ centerX });
                }}
              />
              <ToolSliderRow
                label={messages["Center Y"]}
                min={0}
                max={100}
                value={gradient.centerY}
                formatValue={formatPercent}
                onChange={function changeCenterY(centerY) {
                  update({ centerY });
                }}
              />
            </>
          )}
          <IosSwitchRow
            label={messages.Repeating}
            checked={gradient.repeating}
            onCheckedChange={function changeRepeating(repeating) {
              update({ repeating });
            }}
          />
        </IosListSection>
        <IosListSection className="px-0" header={messages.Interpolation}>
          <ToolSelectRow
            label={messages["Color space"]}
            value={gradient.space}
            options={ownKeys(spaceLabels).map(function createOption(space) {
              return { value: space, label: spaceLabels[space] };
            })}
            onChange={function changeSpace(space) {
              update({ space });
            }}
          />
          {gradient.space === "oklch" ? (
            <ToolSelectRow
              label={messages["Hue interpolation"]}
              value={gradient.hueMethod}
              options={hueMethods.map(function createOption(method) {
                return { value: method, label: messages[hueMethodLabels[method]] };
              })}
              onChange={function changeHueMethod(hueMethod) {
                update({ hueMethod });
              }}
            />
          ) : null}
        </IosListSection>
        <div className="flex flex-col gap-2">
          <CodeOutput
            heading="CSS"
            formatLabel={messages.Format}
            copyLabel={messages.Copy}
            copiedLabel={messages.Copied}
            options={[
              { id: "css", label: "CSS", value: css },
              { id: "tailwind", label: "Tailwind", value: formatGradientTailwind(gradient) },
            ]}
          />
          {css.includes("\n") ? (
            <Text className="px-5 text-ios-footnote text-ios-secondary-label">
              {messages["Browsers without color space interpolation use the first line."]}
            </Text>
          ) : null}
        </div>
        <IosListSection
          className="px-0"
          header={messages["Export PNG"]}
          footer={exportError ? messages["Something went wrong. Try again."] : undefined}
        >
          <ToolNumberRow
            label={messages.Width}
            unit="px"
            min={1}
            max={8192}
            step={1}
            value={exportWidth}
            onChange={setExportWidth}
          />
          <ToolNumberRow
            label={messages.Height}
            unit="px"
            min={1}
            max={8192}
            step={1}
            value={exportHeight}
            onChange={setExportHeight}
          />
        </IosListSection>
        <button
          type="button"
          disabled={
            isExporting ||
            !(exportWidth >= 1 && exportHeight >= 1) ||
            createCanvasStops(gradient).length === 0
          }
          className={iosFilledButtonClassName}
          onClick={function startExport() {
            void exportPng();
          }}
        >
          {messages["Download PNG"]}
        </button>
      </div>
    </div>
  );
}
