"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { BackgroundGeneratorMessageKey } from "./background-generator-messages";

import { iosFilledButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosFloatingActionBar } from "../../../../../../components/ios/ios-floating-action-bar";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { canvasToBlob } from "../../../../../../lib/tools/images";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import { AsyncCopyButton } from "../generators-shared/async-copy-button";
import { createDrawingCanvas } from "../generators-shared/drawing-canvas";
import {
  createGradientImage,
  createMeshCss,
  createPatternCss,
  createTurbulenceCss,
} from "./background-css";
import {
  backgroundModes,
  defaultBackgroundDesign,
  type BackgroundDesign,
  type BackgroundMode,
} from "./background-design";
import { BackgroundPreview } from "./background-preview";
import { GradientEditor } from "./gradient-editor";
import { MeshEditor } from "./mesh-editor";
import { MeshHandles } from "./mesh-handles";
import { NoiseEditor } from "./noise-editor";
import { PatternEditor } from "./pattern-editor";
import { createGrainCss, renderBackground } from "./render-background";

interface BackgroundGeneratorProps {
  readonly messages: ToolMessages<BackgroundGeneratorMessageKey>;
}

const sizePresets = [
  { id: "desktop", label: "Desktop", width: 1920, height: 1080 },
  { id: "4k", label: "4K", width: 3840, height: 2160 },
  { id: "phone", label: "Phone", width: 1179, height: 2556 },
  { id: "tablet", label: "Tablet", width: 2048, height: 2732 },
  { id: "og", label: "Open Graph", width: 1200, height: 630 },
  { id: "x", label: "X Header", width: 1500, height: 500 },
  { id: "square", label: "Square", width: 1080, height: 1080 },
] as const;

const modeLabelKeys = {
  mesh: "Mesh",
  gradient: "Gradient",
  pattern: "Pattern",
  noise: "Noise",
} as const satisfies Record<BackgroundMode, BackgroundGeneratorMessageKey>;

const maxSize = 8192;

function createBackgroundCss(design: BackgroundDesign) {
  switch (design.mode) {
    case "mesh":
      return createMeshCss(design.mesh);
    case "gradient":
      return `background-image: ${createGradientImage(design.gradient)};`;
    case "pattern":
      return createPatternCss(design.pattern);
    case "noise":
      return design.noise.kind === "turbulence" ? createTurbulenceCss(design.noise) : "";
    default:
      throw new RangeError("Unexpected mode");
  }
}

function clampSize(value: number) {
  return Number.isNaN(value) ? value : Math.min(maxSize, Math.max(16, Math.round(value)));
}

export function BackgroundGenerator({ messages }: BackgroundGeneratorProps): React.JSX.Element {
  const [design, setDesign] = useState(defaultBackgroundDesign);
  const [width, setWidth] = useState(1920);
  const [height, setHeight] = useState(1080);
  const [format, setFormat] = useState<"png" | "webp">("png");
  const [selectedPointId, setSelectedPointId] = useState<string>();
  const [isExporting, setIsExporting] = useState(false);
  const [error, setError] = useState("");
  const previewDesign = useDebouncedValue(design, design.mode === "mesh" ? 0 : 80);
  const isValidSize = width >= 16 && height >= 16;
  const presetId =
    sizePresets.find(function matchesSize(preset) {
      return preset.width === width && preset.height === height;
    })?.id ?? "custom";
  const css = createBackgroundCss(design);

  function updateDesign(update: Partial<BackgroundDesign>) {
    setDesign({ ...design, ...update });
  }

  async function exportImage() {
    setIsExporting(true);
    setError("");
    try {
      const canvas = createDrawingCanvas(width, height);
      await renderBackground(canvas, design, 1);
      const blob = await canvasToBlob(canvas, format === "png" ? "image/png" : "image/webp", 0.92);
      downloadBlob(blob, `background-${width}x${height}.${format}`);
    } catch {
      setError(messages["Something went wrong. Try again."]);
    } finally {
      setIsExporting(false);
    }
  }

  return (
    <div className="grid gap-6 pb-24 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
      <div className="flex flex-col gap-4 lg:sticky lg:top-4">
        <IosSegmentedControl
          label={messages.Mode}
          value={design.mode}
          options={backgroundModes.map(function createOption(value) {
            return { value, label: messages[modeLabelKeys[value]] };
          })}
          onChange={function changeMode(mode) {
            updateDesign({ mode });
          }}
        />
        {isValidSize ? (
          <BackgroundPreview
            design={previewDesign}
            width={width}
            height={height}
            label={messages["Background preview"]}
          >
            {design.mode === "mesh" ? (
              <MeshHandles
                points={design.mesh.points}
                selectedId={selectedPointId}
                labelForPoint={function labelPoint(index) {
                  return formatMessage(messages["Color point {number}"], { number: index + 1 });
                }}
                onSelect={setSelectedPointId}
                onMove={function movePoint(id, x, y) {
                  updateDesign({
                    mesh: {
                      ...design.mesh,
                      points: design.mesh.points.map(function updatePoint(point) {
                        return point.id === id ? { ...point, x, y } : point;
                      }),
                    },
                  });
                }}
              />
            ) : null}
          </BackgroundPreview>
        ) : null}
        {css === "" ? (
          <div className="flex justify-end px-1">
            <AsyncCopyButton
              label={messages["Copy CSS"]}
              copiedLabel={messages.Copied}
              getValue={function buildGrainCss() {
                return createGrainCss(design.noise);
              }}
              onError={function reportError() {
                setError(messages["Something went wrong. Try again."]);
              }}
            />
          </div>
        ) : (
          <ToolTextPane
            heading={messages.CSS}
            value={css}
            monospace
            size="sm"
            action={
              <ToolCopyButton
                value={css}
                label={messages["Copy CSS"]}
                copiedLabel={messages.Copied}
              />
            }
          />
        )}
        {error ? (
          <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
            {error}
          </Text>
        ) : null}
      </div>
      <div className="flex flex-col gap-6">
        {design.mode === "mesh" ? (
          <MeshEditor
            mesh={design.mesh}
            messages={messages}
            selectedId={selectedPointId}
            onSelect={setSelectedPointId}
            onChange={function changeMesh(mesh) {
              updateDesign({ mesh });
            }}
          />
        ) : null}
        {design.mode === "gradient" ? (
          <GradientEditor
            gradient={design.gradient}
            messages={messages}
            onChange={function changeGradient(gradient) {
              updateDesign({ gradient });
            }}
          />
        ) : null}
        {design.mode === "pattern" ? (
          <PatternEditor
            pattern={design.pattern}
            messages={messages}
            onChange={function changePattern(pattern) {
              updateDesign({ pattern });
            }}
          />
        ) : null}
        {design.mode === "noise" ? (
          <NoiseEditor
            noise={design.noise}
            messages={messages}
            onChange={function changeNoise(noise) {
              updateDesign({ noise });
            }}
          />
        ) : null}
        <IosListSection className="px-0" header={messages.Size}>
          <ToolSelectRow
            label={messages.Size}
            value={presetId}
            options={[
              ...sizePresets.map(function createOption(preset) {
                const name = preset.label === "4K" ? preset.label : messages[preset.label];
                return { value: preset.id, label: `${name} · ${preset.width}×${preset.height}` };
              }),
              { value: "custom", label: messages.Custom },
            ]}
            onChange={function choosePreset(id) {
              const preset = sizePresets.find(function matchesId(candidate) {
                return candidate.id === id;
              });
              if (!preset) return;
              setWidth(preset.width);
              setHeight(preset.height);
            }}
          />
          <ToolNumberRow
            label={messages.Width}
            min={16}
            max={maxSize}
            step={1}
            unit="px"
            value={width}
            onChange={function changeWidth(value) {
              setWidth(clampSize(value));
            }}
          />
          <ToolNumberRow
            label={messages.Height}
            min={16}
            max={maxSize}
            step={1}
            unit="px"
            value={height}
            onChange={function changeHeight(value) {
              setHeight(clampSize(value));
            }}
          />
          <ToolSelectRow
            label={messages.Format}
            value={format}
            options={[
              { value: "png", label: "PNG" },
              { value: "webp", label: "WebP" },
            ]}
            onChange={setFormat}
          />
        </IosListSection>
      </div>
      <IosFloatingActionBar>
        <button
          type="button"
          disabled={!isValidSize || isExporting}
          className={cn(iosFilledButtonClassName, "pointer-events-auto w-full max-w-sm")}
          onClick={function startExport() {
            void exportImage();
          }}
        >
          <span aria-live="polite">
            {isExporting ? messages["Processing…"] : messages.Download}
          </span>
        </button>
      </IosFloatingActionBar>
    </div>
  );
}
