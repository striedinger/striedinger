"use client";
import type * as React from "react";

import { PhotoIcon } from "@workspace/icons/photo-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ImageSplitMessageKey } from "./image-split-messages";

import {
  iosChipButtonClassName,
  iosFilledButtonClassName,
} from "../../../../../../components/ios/ios-button-styles";
import { IosFileDropZone } from "../../../../../../components/ios/ios-file-drop-zone";
import { IosFloatingActionBar } from "../../../../../../components/ios/ios-floating-action-bar";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";
import { ToolFilePicker } from "../../../../../../components/tools/tool-file-picker";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { getBaseName } from "../../../../../../lib/tools/file-names";
import { hasText } from "../../../../../../lib/values";
import { CollectionNoticeText } from "../batch-shared/collection-notice-text";
import { downloadOutputs } from "../batch-shared/download-outputs";
import { batchOutputFormats, type BatchOutputFormat } from "../batch-shared/output-format";
import { OutputFormatRows } from "../batch-shared/output-format-rows";
import { useImageCollection } from "../batch-shared/use-image-collection";
import {
  computeTiles,
  maxGridSide,
  maxTiles,
  type SplitMode,
  type SplitOptions,
  type TileOrder,
} from "./split-geometry";
import { SplitPreview } from "./split-preview";
import { exportTiles } from "./split-tiles";

const gridPresets = [
  { columns: 3, rows: 1 },
  { columns: 3, rows: 2 },
  { columns: 3, rows: 3 },
  { columns: 2, rows: 2 },
] as const;

const splitModeLabelKeys = {
  grid: "Rows and Columns",
  tile: "Tile Size",
} as const satisfies Record<SplitMode, ImageSplitMessageKey>;

const orderLabelKeys = {
  reading: "Reading order",
  posting: "Instagram posting order",
} as const satisfies Record<TileOrder, ImageSplitMessageKey>;

interface ImageSplitProps {
  readonly messages: ToolMessages<ImageSplitMessageKey>;
}

export function ImageSplit({ messages }: ImageSplitProps): React.JSX.Element {
  const collection = useImageCollection({ bitmapMaxSide: Number.POSITIVE_INFINITY, maxFiles: 1 });
  const [options, setOptions] = useState<SplitOptions>({
    columns: 3,
    mode: "grid",
    rows: 3,
    squareTiles: false,
    tileHeight: 512,
    tileWidth: 512,
  });
  const [order, setOrder] = useState<TileOrder>("reading");
  const [format, setFormat] = useState<BatchOutputFormat>("keep");
  const [quality, setQuality] = useState(92);
  const [savedCount, setSavedCount] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [image] = collection.images;
  const tiles = image ? computeTiles(image.width, image.height, options) : [];
  const [firstTile] = tiles;
  const noticeLabels = {
    rejected: messages["Files that could not be read: {count}"],
    skipped: messages["Files over the limit of {max} that were skipped: {count}"],
  };

  function updateOptions(patch: Partial<SplitOptions>) {
    setOptions(function mergeOptions(current) {
      return { ...current, ...patch };
    });
  }

  function replaceImage(files: readonly File[]) {
    setError(null);
    void collection.add(files.slice(0, 1), true);
  }

  async function saveTiles() {
    if (!image?.bitmap || tiles.length === 0) return;
    setError(null);
    setSavedCount(0);
    try {
      const files = await exportTiles(
        image.bitmap,
        tiles,
        {
          baseName: getBaseName(image.file.name),
          format,
          order,
          quality,
          sourceType: image.file.type,
        },
        setSavedCount,
      );
      await downloadOutputs(files, `${getBaseName(image.file.name)}-tiles.zip`);
    } catch {
      setError(messages["Something went wrong. Try again."]);
    } finally {
      setSavedCount(null);
    }
  }

  if (!image) {
    return (
      <>
        <ToolFilePicker
          accept="image/*"
          icon={<PhotoIcon />}
          labels={{
            choose: messages["Choose Image"],
            description:
              messages["Cut an image into a grid of tiles, such as a 3 × 3 Instagram grid."],
            drop: messages["Drop files to add them"],
            note: messages["Your files stay on this device."],
            title: collection.isLoading
              ? messages["Processing…"]
              : messages["Add an image to split"],
          }}
          onFiles={replaceImage}
        />
        <CollectionNoticeText labels={noticeLabels} maxFiles={1} notice={collection.notice} />
      </>
    );
  }

  return (
    <div className="flex flex-col gap-6 pb-24">
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-3 px-1">
          <Text
            numberOfLines={1}
            className="px-4 text-ios-subheadline font-semibold text-ios-secondary-label"
          >
            {`${image.file.name} · ${image.width} × ${image.height}`}
          </Text>
          <ToolFileButton
            accept="image/*"
            label={messages["Choose Another"]}
            onFiles={replaceImage}
          />
        </div>
        <SplitPreview
          image={image}
          label={image.file.name}
          options={options}
          order={order}
          tiles={tiles}
        />
        <Text aria-live="polite" className="px-5 text-ios-footnote text-ios-secondary-label">
          {firstTile
            ? formatMessage(messages["{count} tiles, about {width} × {height} px each"], {
                count: tiles.length,
                height: firstTile.height,
                width: firstTile.width,
              })
            : formatMessage(messages["Too many tiles. The limit is {max}."], { max: maxTiles })}
        </Text>
      </div>
      <CollectionNoticeText labels={noticeLabels} maxFiles={1} notice={collection.notice} />
      <div className="flex flex-col gap-4">
        <IosSegmentedControl
          label={messages["Split by"]}
          value={options.mode}
          options={(["grid", "tile"] as const).map(function createOption(mode) {
            return { value: mode, label: messages[splitModeLabelKeys[mode]] };
          })}
          onChange={function changeMode(mode) {
            updateOptions({ mode });
          }}
        />
        {options.mode === "grid" ? (
          <fieldset className="flex flex-wrap gap-2 px-1" aria-label={messages.Presets}>
            {gridPresets.map(function renderPreset(preset) {
              const isActive = preset.columns === options.columns && preset.rows === options.rows;
              return (
                <button
                  key={`${preset.columns}x${preset.rows}`}
                  type="button"
                  aria-pressed={isActive}
                  className={cn(iosChipButtonClassName, isActive && "bg-ios-tint text-white")}
                  onClick={function applyPreset() {
                    updateOptions({ columns: preset.columns, rows: preset.rows });
                  }}
                >
                  {`${preset.columns} × ${preset.rows}`}
                </button>
              );
            })}
          </fieldset>
        ) : null}
        <IosListSection className="px-0" label={messages["Split by"]}>
          {options.mode === "grid" ? (
            <>
              <ToolNumberRow
                label={messages.Columns}
                min={1}
                max={maxGridSide}
                step={1}
                value={options.columns}
                onChange={function changeColumns(columns) {
                  updateOptions({ columns });
                }}
              />
              <ToolNumberRow
                label={messages.Rows}
                min={1}
                max={maxGridSide}
                step={1}
                value={options.rows}
                onChange={function changeRows(rows) {
                  updateOptions({ rows });
                }}
              />
              <IosSwitchRow
                label={messages["Square tiles"]}
                checked={options.squareTiles}
                onCheckedChange={function changeSquare(squareTiles) {
                  updateOptions({ squareTiles });
                }}
              />
            </>
          ) : (
            <>
              <ToolNumberRow
                label={messages["Tile width"]}
                unit="px"
                min={16}
                step={1}
                value={options.tileWidth}
                onChange={function changeTileWidth(tileWidth) {
                  updateOptions({ tileWidth });
                }}
              />
              <ToolNumberRow
                label={messages["Tile height"]}
                unit="px"
                min={16}
                step={1}
                value={options.tileHeight}
                onChange={function changeTileHeight(tileHeight) {
                  updateOptions({ tileHeight });
                }}
              />
            </>
          )}
          <ToolSelectRow
            label={messages["File order"]}
            value={order}
            options={(["reading", "posting"] as const).map(function createOption(value) {
              return { value, label: messages[orderLabelKeys[value]] };
            })}
            onChange={setOrder}
          />
        </IosListSection>
        <IosListSection
          className="px-0"
          header={messages.Output}
          footer={
            order === "posting"
              ? messages[
                  "Post the tiles in file order: the last tile first, so the grid lines up on your profile."
                ]
              : undefined
          }
        >
          <OutputFormatRows
            formats={batchOutputFormats}
            labels={{
              format: messages.Format,
              keep: messages["Same as original"],
              quality: messages.Quality,
            }}
            value={format}
            quality={quality}
            onFormatChange={setFormat}
            onQualityChange={setQuality}
          />
        </IosListSection>
      </div>
      {hasText(error) ? (
        <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
          {error}
        </Text>
      ) : null}
      <IosFileDropZone label={messages["Drop files to add them"]} onFiles={replaceImage} />
      <IosFloatingActionBar>
        <button
          type="button"
          disabled={savedCount !== null || tiles.length === 0}
          aria-live="polite"
          className={cn(iosFilledButtonClassName, "pointer-events-auto w-full max-w-sm")}
          onClick={function startSaving() {
            void saveTiles();
          }}
        >
          {savedCount === null
            ? tiles.length === 1
              ? messages.Download
              : formatMessage(messages["Download {count} Tiles"], { count: tiles.length })
            : formatMessage(messages["Saving {done} of {total}…"], {
                done: savedCount,
                total: tiles.length,
              })}
        </button>
      </IosFloatingActionBar>
    </div>
  );
}
