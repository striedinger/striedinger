"use client";
import type * as React from "react";

import { SquareGridIcon } from "@workspace/icons/square-grid-icon";
import { XIcon } from "@workspace/icons/x-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ReadonlyValue } from "../../../../../../lib/values";
import type { SpriteSheetMessageKey } from "./sprite-sheet-generator-messages";

import { BlobImage } from "../../../../../../components/blob-image";
import {
  iosChipButtonClassName,
  iosFilledButtonClassName,
} from "../../../../../../components/ios/ios-button-styles";
import { IosFileDropZone } from "../../../../../../components/ios/ios-file-drop-zone";
import { IosFloatingActionBar } from "../../../../../../components/ios/ios-floating-action-bar";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";
import { ToolFilePicker } from "../../../../../../components/tools/tool-file-picker";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolPreviewSurface } from "../../../../../../components/tools/tool-preview-surface";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { processBatch } from "../../../../../../lib/batch";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { createZip } from "../../../../../../lib/tools/create-zip";
import { canvasToBlob, loadImageBitmap } from "../../../../../../lib/tools/images";
import { createDrawingCanvas } from "../generators-shared/drawing-canvas";
import { formatPixels } from "../generators-shared/format-units";
import { packSprites, spriteLayouts, type SpriteLayout } from "./pack-sprites";
import { renderSpriteSheet } from "./render-sprite-sheet";
import {
  createSpriteCss,
  createSpriteNames,
  createTexturePackerAtlas,
} from "./sprite-sheet-output";

interface SpriteSheetGeneratorProps {
  readonly messages: ToolMessages<SpriteSheetMessageKey>;
}

interface Sprite {
  readonly bitmap: ImageBitmap;
  readonly file: File;
  readonly id: string;
}

const maxSprites = 500;
const maxSheetSize = 8192;
const imageName = "sprites.png";

const layoutLabelKeys = {
  packed: "Packed",
  grid: "Grid",
  row: "Row",
  column: "Column",
} as const satisfies Record<SpriteLayout, SpriteSheetMessageKey>;

const densities = ["1", "2", "3"] as const;

export function SpriteSheetGenerator({ messages }: SpriteSheetGeneratorProps): React.JSX.Element {
  const [sprites, setSprites] = useState<Sprite[]>([]);
  const [layoutMode, setLayoutMode] = useState<SpriteLayout>("packed");
  const [padding, setPadding] = useState(2);
  const [powerOfTwo, setPowerOfTwo] = useState(false);
  const [density, setDensity] = useState<(typeof densities)[number]>("1");
  const [output, setOutput] = useState<"css" | "json">("css");
  const [isExporting, setIsExporting] = useState(false);
  const [error, setError] = useState("");
  const scale = Number(density);
  const fileNames = sprites.map(function selectName(sprite) {
    return sprite.file.name;
  });
  const names = createSpriteNames(fileNames);
  const layout = packSprites(
    sprites.map(function selectSize(sprite) {
      return { width: sprite.bitmap.width, height: sprite.bitmap.height };
    }),
    { layout: layoutMode, padding, powerOfTwo },
  );
  const isTooLarge = layout.width > maxSheetSize || layout.height > maxSheetSize;
  const code =
    output === "css"
      ? createSpriteCss(layout, names, imageName, scale)
      : createTexturePackerAtlas(layout, fileNames, imageName, scale);
  const bitmaps = sprites.map(function selectBitmap(sprite) {
    return sprite.bitmap;
  });

  async function addFiles(files: readonly File[]) {
    const loaded: Sprite[] = [];
    for await (const file of processBatch(
      files.slice(0, Math.max(0, maxSprites - sprites.length)),
    )) {
      try {
        loaded.push({ bitmap: await loadImageBitmap(file), file, id: crypto.randomUUID() });
      } catch {
        setError(messages["This file could not be read."]);
      }
    }
    setSprites(function appendSprites<Item extends Sprite>(current: readonly Readonly<Item>[]) {
      return [...current, ...loaded];
    });
  }

  function addFileList(files: readonly File[]) {
    void addFiles(files);
  }

  function renderSheetBlob() {
    const canvas = createDrawingCanvas(layout.width, layout.height);
    renderSpriteSheet(canvas, layout, bitmaps);
    return canvasToBlob(canvas, "image/png");
  }

  async function exportSheet(kind: "png" | "zip") {
    setIsExporting(true);
    setError("");
    try {
      const png = await renderSheetBlob();
      if (kind === "png") {
        downloadBlob(png, imageName);
        return;
      }
      const zip = await createZip([
        { name: imageName, data: png },
        {
          name: "sprites.css",
          data: new TextEncoder().encode(createSpriteCss(layout, names, imageName, scale)),
        },
        {
          name: "sprites.json",
          data: new TextEncoder().encode(
            createTexturePackerAtlas(layout, fileNames, imageName, scale),
          ),
        },
      ]);
      downloadBlob(zip, "sprite-sheet.zip");
    } catch {
      setError(messages["Something went wrong. Try again."]);
    } finally {
      setIsExporting(false);
    }
  }

  if (sprites.length === 0) {
    return (
      <>
        <ToolFilePicker
          accept="image/*"
          multiple
          icon={<SquareGridIcon />}
          labels={{
            choose: messages["Choose Images"],
            description:
              messages[
                "Pack icons or animation frames into one PNG with CSS classes and a JSON atlas."
              ],
            drop: messages["Drop files to add them"],
            note: messages["Your files stay on this device."],
            title: messages["Make a sprite sheet"],
          }}
          onFiles={addFileList}
        />
        {error ? (
          <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
            {error}
          </Text>
        ) : null}
      </>
    );
  }

  return (
    <div className="grid gap-6 pb-24 lg:grid-cols-2 lg:items-start">
      <div className="flex flex-col gap-6">
        <section className="flex flex-col gap-2" aria-label={messages.Preview}>
          <Text
            className="px-5 text-ios-footnote text-ios-secondary-label tabular-nums"
            aria-live="polite"
          >
            {formatMessage(messages["{width} × {height} px"], {
              width: layout.width,
              height: layout.height,
            })}
          </Text>
          <ToolPreviewSurface className="max-h-128 overflow-auto">
            {isTooLarge ? null : (
              <canvas
                aria-label={messages["Sprite sheet preview"]}
                width={layout.width}
                height={layout.height}
                className="h-auto max-h-120 w-auto max-w-full [image-rendering:pixelated]"
                ref={function drawSheet<CanvasType extends HTMLCanvasElement>(
                  canvas: ReadonlyValue<CanvasType> | null,
                ) {
                  if (canvas) renderSpriteSheet(canvas, layout, bitmaps);
                }}
              >
                {messages["Sprite sheet preview"]}
              </canvas>
            )}
          </ToolPreviewSurface>
          {isTooLarge ? (
            <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
              {messages["The sheet would be larger than 8192 pixels. Use fewer or smaller images."]}
            </Text>
          ) : null}
        </section>
        <IosListSection
          className="px-0"
          footer={
            messages[
              "For high-density sprites, the CSS divides every size by the pixel density so they stay sharp on Retina screens."
            ]
          }
        >
          <ToolSelectRow
            label={messages.Layout}
            value={layoutMode}
            options={spriteLayouts.map(function createOption(value) {
              return { value, label: messages[layoutLabelKeys[value]] };
            })}
            onChange={setLayoutMode}
          />
          <ToolSliderRow
            label={messages.Padding}
            min={0}
            max={32}
            value={padding}
            formatValue={formatPixels}
            onChange={setPadding}
          />
          <IosSwitchRow
            label={messages["Power of Two"]}
            checked={powerOfTwo}
            onCheckedChange={setPowerOfTwo}
          />
          <ToolSelectRow
            label={messages["Pixel Density"]}
            value={density}
            options={densities.map(function createOption(value) {
              return { value, label: `@${value}x` };
            })}
            onChange={setDensity}
          />
        </IosListSection>
        {error ? (
          <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
            {error}
          </Text>
        ) : null}
      </div>
      <div className="flex flex-col gap-6">
        <section className="flex flex-col" aria-label={messages.Sprites}>
          <div className="flex items-center justify-between gap-3 px-5 pb-1.5">
            <Text as="h2" className="text-ios-subheadline font-semibold text-ios-secondary-label">
              {messages.Sprites} ({sprites.length})
            </Text>
            <span className="flex gap-2">
              <ToolFileButton
                accept="image/*"
                multiple
                label={messages["Add More"]}
                onFiles={addFileList}
              />
              <button
                type="button"
                className={cn(iosChipButtonClassName, "text-ios-red")}
                onClick={function clearSprites() {
                  for (const sprite of sprites) sprite.bitmap.close();
                  setSprites([]);
                }}
              >
                {messages.Clear}
              </button>
            </span>
          </div>
          <ul className="m-0 grid max-h-80 list-none grid-cols-4 gap-2 overflow-y-auto rounded-ios-xl bg-ios-grouped-cell p-2 sm:grid-cols-6">
            {sprites.map(function renderSprite(sprite, index) {
              return (
                <li
                  key={sprite.id}
                  className="relative flex min-w-0 flex-col items-center gap-1 rounded-ios-md bg-ios-tertiary-fill p-1.5"
                >
                  <BlobImage alt="" blob={sprite.file} className="size-10 object-contain" />
                  <Text
                    as="span"
                    family="mono"
                    className="w-full truncate text-center text-ios-caption2 text-ios-secondary-label"
                  >
                    {names[index]}
                  </Text>
                  <button
                    type="button"
                    aria-label={`${messages.Remove} ${sprite.file.name}`}
                    className="absolute -top-1 -right-1 flex size-5 items-center justify-center rounded-full bg-ios-gray text-white outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/50 [&_svg]:size-3"
                    onClick={function removeSprite() {
                      sprite.bitmap.close();
                      setSprites(
                        sprites.filter(function keepOthers(other) {
                          return other.id !== sprite.id;
                        }),
                      );
                    }}
                  >
                    <XIcon aria-hidden="true" strokeWidth={3} />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
        <div className="flex flex-col gap-3">
          <IosSegmentedControl
            label={messages.Output}
            value={output}
            options={[
              { value: "css", label: "CSS" },
              { value: "json", label: "JSON" },
            ]}
            onChange={setOutput}
          />
          <ToolTextPane
            heading={output === "css" ? "sprites.css" : "sprites.json"}
            value={code}
            monospace
            action={
              <ToolCopyButton label={messages.Copy} copiedLabel={messages.Copied} value={code} />
            }
          />
          <button
            type="button"
            disabled={isTooLarge || isExporting}
            className={cn(iosChipButtonClassName, "self-center")}
            onClick={function downloadPng() {
              void exportSheet("png");
            }}
          >
            {messages["Download PNG"]}
          </button>
        </div>
      </div>
      <IosFileDropZone label={messages["Drop files to add them"]} onFiles={addFileList} />
      <IosFloatingActionBar>
        <button
          type="button"
          disabled={isTooLarge || isExporting}
          className={cn(iosFilledButtonClassName, "pointer-events-auto w-full max-w-sm")}
          onClick={function downloadZip() {
            void exportSheet("zip");
          }}
        >
          <span aria-live="polite">
            {isExporting ? messages["Processing…"] : messages["Download ZIP"]}
          </span>
        </button>
      </IosFloatingActionBar>
    </div>
  );
}
