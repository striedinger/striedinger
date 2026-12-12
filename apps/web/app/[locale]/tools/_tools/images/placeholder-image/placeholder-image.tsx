"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ReadonlyValue } from "../../../../../../lib/values";
import type { PlaceholderImageMessageKey } from "./placeholder-image-messages";

import {
  iosChipButtonClassName,
  iosFilledButtonClassName,
} from "../../../../../../components/ios/ios-button-styles";
import { IosFloatingActionBar } from "../../../../../../components/ios/ios-floating-action-bar";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolColorRow } from "../../../../../../components/tools/tool-color-row";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { ToolPreviewSurface } from "../../../../../../components/tools/tool-preview-surface";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { processBatch } from "../../../../../../lib/batch";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { createZip } from "../../../../../../lib/tools/create-zip";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import { AsyncCopyButton } from "../generators-shared/async-copy-button";
import { fitWithin } from "../generators-shared/fit-size";
import { formatPixels } from "../generators-shared/format-units";
import { maxPlaceholderSize, parseSizeList, type PlaceholderDesign } from "./placeholder-design";
import {
  createPlaceholderDataUri,
  paintPlaceholder,
  renderPlaceholder,
  type PlaceholderFormat,
} from "./render-placeholder";

interface PlaceholderImageProps {
  readonly messages: ToolMessages<PlaceholderImageMessageKey>;
}

const presets = [
  { id: "150x150", width: 150, height: 150, label: "Thumbnail" },
  { id: "300x250", width: 300, height: 250, label: "Medium Rectangle" },
  { id: "728x90", width: 728, height: 90, label: "Leaderboard" },
  { id: "1200x630", width: 1200, height: 630, label: "Open Graph" },
  { id: "1080x1080", width: 1080, height: 1080, label: "Square Post" },
  { id: "1080x1920", width: 1080, height: 1920, label: "Story" },
  { id: "1280x720", width: 1280, height: 720, label: "HD" },
  { id: "1920x1080", width: 1920, height: 1080, label: "Full HD" },
  { id: "800x600", width: 800, height: 600, label: "SVGA" },
] as const;

const formats = ["png", "jpeg", "webp", "svg"] as const;
const extensions: Readonly<Record<PlaceholderFormat, string>> = {
  png: "png",
  jpeg: "jpg",
  webp: "webp",
  svg: "svg",
};
const previewSize = 640;

function clampSize(value: number) {
  return Number.isNaN(value) ? value : Math.min(maxPlaceholderSize, Math.max(1, Math.round(value)));
}

function presetLabel(
  preset: (typeof presets)[number],
  messages: PlaceholderImageProps["messages"],
) {
  const name =
    preset.label === "HD" || preset.label === "Full HD" || preset.label === "SVGA"
      ? preset.label
      : messages[preset.label];
  return `${name} · ${preset.width}×${preset.height}`;
}

export function PlaceholderImage({ messages }: PlaceholderImageProps): React.JSX.Element {
  const [design, setDesign] = useState<PlaceholderDesign>({
    background: "#d1d1d6",
    fontSize: 0,
    height: 630,
    text: "",
    textColor: "#3a3a3c",
    width: 1200,
  });
  const [format, setFormat] = useState<PlaceholderFormat>("png");
  const [batch, setBatch] = useState("300x250\n728x90\n1200x630");
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState("");
  const isValid = design.width >= 1 && design.height >= 1;
  const previewDesign = useDebouncedValue(design, 120);
  const batchSizes = parseSizeList(batch);
  const presetId =
    presets.find(function matchesSize(preset) {
      return preset.width === design.width && preset.height === design.height;
    })?.id ?? "custom";
  const preview = isValid
    ? fitWithin(previewDesign.width, previewDesign.height, previewSize, previewSize)
    : undefined;

  function update(change: Partial<PlaceholderDesign>) {
    setDesign({ ...design, ...change });
  }

  async function run(task: () => Promise<void>) {
    setIsBusy(true);
    setError("");
    try {
      await task();
    } catch {
      setError(messages["Something went wrong. Try again."]);
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <div className="grid gap-6 pb-24 lg:grid-cols-2 lg:items-start">
      <div className="flex flex-col gap-3">
        <ToolPreviewSurface className="min-h-48">
          {preview ? (
            <canvas
              aria-label={messages["Placeholder preview"]}
              width={previewDesign.width}
              height={previewDesign.height}
              className="block h-auto max-w-full shadow-ios-raised"
              style={{
                width: preview.width,
                aspectRatio: `${previewDesign.width} / ${previewDesign.height}`,
              }}
              ref={function drawPreview<CanvasType extends HTMLCanvasElement>(
                canvas: ReadonlyValue<CanvasType> | null,
              ) {
                if (canvas && previewDesign.width * previewDesign.height <= 16_000_000) {
                  paintPlaceholder(canvas, previewDesign);
                }
              }}
            >
              {messages["Placeholder preview"]}
            </canvas>
          ) : null}
        </ToolPreviewSurface>
        <IosSegmentedControl
          label={messages.Format}
          value={format}
          options={formats.map(function createOption(value) {
            return { value, label: value.toUpperCase() };
          })}
          onChange={setFormat}
        />
        <AsyncCopyButton
          className="self-center"
          label={messages["Copy Data URI"]}
          copiedLabel={messages.Copied}
          disabled={!isValid}
          getValue={function buildDataUri() {
            return createPlaceholderDataUri(design, format);
          }}
          onError={function reportError() {
            setError(messages["Something went wrong. Try again."]);
          }}
        />
        {error ? (
          <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
            {error}
          </Text>
        ) : null}
      </div>
      <div className="flex flex-col gap-6">
        <IosListSection
          className="px-0"
          footer={messages["Use {width} and {height} in the text to insert the size."]}
        >
          <ToolSelectRow
            label={messages.Preset}
            value={presetId}
            options={[
              { value: "custom", label: messages.Custom },
              ...presets.map(function createOption(preset) {
                return { value: preset.id, label: presetLabel(preset, messages) };
              }),
            ]}
            onChange={function choosePreset(id) {
              const preset = presets.find(function matchesId(candidate) {
                return candidate.id === id;
              });
              if (preset) update({ width: preset.width, height: preset.height });
            }}
          />
          <ToolNumberRow
            label={messages.Width}
            min={1}
            max={maxPlaceholderSize}
            step={1}
            unit="px"
            value={design.width}
            onChange={function changeWidth(width) {
              update({ width: clampSize(width) });
            }}
          />
          <ToolNumberRow
            label={messages.Height}
            min={1}
            max={maxPlaceholderSize}
            step={1}
            unit="px"
            value={design.height}
            onChange={function changeHeight(height) {
              update({ height: clampSize(height) });
            }}
          />
          <ToolTextInputRow
            label={messages.Text}
            placeholder={`${design.width}×${design.height}`}
            value={design.text}
            onChange={function changeText(text) {
              update({ text });
            }}
          />
          <ToolColorRow
            label={messages.Background}
            value={design.background}
            onChange={function changeBackground(background) {
              update({ background });
            }}
          />
          <ToolColorRow
            label={messages["Text Color"]}
            value={design.textColor}
            onChange={function changeTextColor(textColor) {
              update({ textColor });
            }}
          />
          <IosSwitchRow
            label={messages["Automatic Font Size"]}
            checked={design.fontSize === 0}
            onCheckedChange={function toggleAutoSize(automatic) {
              update({
                fontSize: automatic
                  ? 0
                  : Math.max(8, Math.round(Math.min(design.width, design.height) / 5)),
              });
            }}
          />
          {design.fontSize === 0 ? null : (
            <ToolSliderRow
              label={messages["Font Size"]}
              min={6}
              max={400}
              value={design.fontSize}
              formatValue={formatPixels}
              onChange={function changeFontSize(fontSize) {
                update({ fontSize });
              }}
            />
          )}
        </IosListSection>
        <ToolTextPane
          heading={messages.Batch}
          value={batch}
          monospace
          size="sm"
          placeholder={
            messages["Sizes such as 300x250, 728x90, one per line or separated by commas."]
          }
          onChange={setBatch}
          action={
            <button
              type="button"
              disabled={batchSizes.length === 0 || isBusy}
              className={iosChipButtonClassName}
              onClick={function downloadBatch() {
                void run(async function zipBatch() {
                  const entries = [];
                  for await (const size of processBatch(batchSizes)) {
                    const data = await renderPlaceholder({ ...design, ...size }, format);
                    entries.push({
                      name: `placeholder-${size.width}x${size.height}.${extensions[format]}`,
                      data,
                    });
                  }
                  downloadBlob(await createZip(entries), "placeholders.zip");
                });
              }}
            >
              {formatMessage(messages["Download {count} as ZIP"], { count: batchSizes.length })}
            </button>
          }
          footer={
            <Text className="text-ios-footnote text-ios-secondary-label">
              {messages["Sizes such as 300x250, 728x90, one per line or separated by commas."]}
            </Text>
          }
        />
        <Text className="px-5 text-ios-footnote text-ios-secondary-label">
          {messages["Everything runs on this device. Nothing is uploaded."]}
        </Text>
      </div>
      <IosFloatingActionBar>
        <button
          type="button"
          disabled={!isValid || isBusy}
          className={cn(iosFilledButtonClassName, "pointer-events-auto w-full max-w-sm")}
          onClick={function downloadImage() {
            void run(async function saveImage() {
              const blob = await renderPlaceholder(design, format);
              downloadBlob(
                blob,
                `placeholder-${design.width}x${design.height}.${extensions[format]}`,
              );
            });
          }}
        >
          <span aria-live="polite">{isBusy ? messages["Processing…"] : messages.Download}</span>
        </button>
      </IosFloatingActionBar>
    </div>
  );
}
