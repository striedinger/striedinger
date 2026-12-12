"use client";
import type * as React from "react";

import { PhotoIcon } from "@workspace/icons/photo-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ImageCombineMessageKey } from "./image-combine-messages";

import { iosFilledButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosFloatingActionBar } from "../../../../../../components/ios/ios-floating-action-bar";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolColorRow } from "../../../../../../components/tools/tool-color-row";
import { ToolFilePicker } from "../../../../../../components/tools/tool-file-picker";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { canvasToBlob, getImageExtension } from "../../../../../../lib/tools/images";
import { hasText } from "../../../../../../lib/values";
import { getCanvasLimitScale, getCanvasLimits } from "../batch-shared/canvas-limits";
import { CollectionNoticeText } from "../batch-shared/collection-notice-text";
import { ImageCollectionHeader } from "../batch-shared/image-collection-header";
import {
  exportFormats,
  resolveOutputType,
  supportsTransparency,
  type ExportFormat,
} from "../batch-shared/output-format";
import { OutputFormatRows } from "../batch-shared/output-format-rows";
import { useImageCollection } from "../batch-shared/use-image-collection";
import { CombineImageRow } from "./combine-image-row";
import {
  combineAlignments,
  combineDirections,
  computeCombineLayout,
  scaleLayout,
  sizeMatchings,
  type CombineAlignment,
  type CombineDirection,
  type CombineOptions,
  type SizeMatching,
} from "./combine-layout";
import { CombinePreview } from "./combine-preview";
import { renderCombined } from "./render-combined";

const maxFiles = 24;

const directionLabelKeys = {
  vertical: "Vertical",
  horizontal: "Horizontal",
  grid: "Grid",
} as const satisfies Record<CombineDirection, ImageCombineMessageKey>;

const alignmentLabelKeys = {
  vertical: { start: "Left", center: "Center", end: "Right" },
  horizontal: { start: "Top", center: "Center", end: "Bottom" },
  grid: { start: "Top left", center: "Center", end: "Bottom right" },
} as const satisfies Record<CombineDirection, Record<CombineAlignment, ImageCombineMessageKey>>;

const matchingLabelKeys = {
  original: "Original sizes",
  smallest: "Match smallest",
  largest: "Match largest",
} as const satisfies Record<SizeMatching, ImageCombineMessageKey>;

function formatPixels(value: number) {
  return `${value} px`;
}

interface ImageCombineProps {
  readonly messages: ToolMessages<ImageCombineMessageKey>;
}

export function ImageCombine({ messages }: ImageCombineProps): React.JSX.Element {
  const collection = useImageCollection({ bitmapMaxSide: Number.POSITIVE_INFINITY, maxFiles });
  const [options, setOptions] = useState<CombineOptions>({
    alignment: "center",
    columns: 2,
    direction: "vertical",
    padding: 0,
    sizeMatching: "original",
    spacing: 0,
  });
  const [background, setBackground] = useState("#ffffff");
  const [transparent, setTransparent] = useState(false);
  const [format, setFormat] = useState<ExportFormat>("png");
  const [quality, setQuality] = useState(90);
  const [isExporting, setIsExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  const { images } = collection;
  const bitmaps = images.flatMap(function collectBitmap(image) {
    return image.bitmap ? [image.bitmap] : [];
  });
  const layout = computeCombineLayout(images, options);
  const limitScale = getCanvasLimitScale(layout.width, layout.height, getCanvasLimits());
  const outputWidth = Math.round(layout.width * limitScale);
  const outputHeight = Math.round(layout.height * limitScale);
  const fill = transparent ? null : background;
  const noticeLabels = {
    rejected: messages["Files that could not be read: {count}"],
    skipped: messages["Files over the limit of {max} that were skipped: {count}"],
  };

  function updateOptions(patch: Partial<CombineOptions>) {
    setOptions(function mergeOptions(current) {
      return { ...current, ...patch };
    });
  }

  async function exportCombined() {
    setIsExporting(true);
    setError(null);
    try {
      const type = resolveOutputType(format, "");
      const canvas = renderCombined(
        bitmaps,
        scaleLayout(layout, limitScale),
        fill ?? (supportsTransparency(type) ? null : "#ffffff"),
        true,
      );
      const blob = await canvasToBlob(canvas, type, quality / 100);
      downloadBlob(blob, `combined-${outputWidth}x${outputHeight}.${getImageExtension(type)}`);
    } catch {
      setError(messages["Something went wrong. Try again."]);
    } finally {
      setIsExporting(false);
    }
  }

  if (images.length === 0 && !collection.isLoading) {
    return (
      <>
        <ToolFilePicker
          accept="image/*"
          multiple
          icon={<PhotoIcon />}
          labels={{
            choose: messages["Select Images"],
            description:
              messages[
                "Stitch screenshots and photos into one image, stacked, side by side, or in a grid."
              ],
            drop: messages["Drop files to add them"],
            note: messages["Your files stay on this device."],
            title: messages["Add images to combine"],
          }}
          onFiles={function addFiles(files) {
            void collection.add(files);
          }}
        />
        <CollectionNoticeText
          labels={noticeLabels}
          maxFiles={maxFiles}
          notice={collection.notice}
        />
      </>
    );
  }

  return (
    <div className="flex flex-col gap-6 pb-24">
      <ImageCollectionHeader
        labels={{
          add: messages["Add More"],
          clear: messages.Clear,
          drop: messages["Drop files to add them"],
          summary: collection.isLoading
            ? messages["Processing…"]
            : formatMessage(messages["Images: {count}"], { count: images.length }),
        }}
        onClear={collection.clear}
        onFiles={function addFiles(files) {
          void collection.add(files);
        }}
      />
      <CollectionNoticeText labels={noticeLabels} maxFiles={maxFiles} notice={collection.notice} />
      {bitmaps.length > 0 ? (
        <div className="flex flex-col gap-2">
          <CombinePreview
            images={bitmaps}
            layout={layout}
            background={fill}
            label={messages.Preview}
          />
          <Text
            aria-live="polite"
            className="px-5 text-ios-footnote text-ios-secondary-label tabular-nums"
          >
            {`${outputWidth} × ${outputHeight} px`}
          </Text>
          {limitScale < 1 ? (
            <Text
              aria-live="polite"
              aria-atomic="true"
              className="px-5 text-ios-footnote text-ios-orange"
            >
              {formatMessage(
                messages[
                  "The result is scaled to {percent}% to stay within this browser's canvas limits."
                ],
                { percent: Math.floor(limitScale * 100) },
              )}
            </Text>
          ) : null}
        </div>
      ) : null}
      <IosListSection
        className="px-0"
        header={messages.Order}
        footer={messages["Drag images or use the arrows to change the order."]}
      >
        {images.map(function renderImage(image, index) {
          return (
            <CombineImageRow
              key={image.id}
              image={image}
              index={index}
              isLast={index === images.length - 1}
              isDropTarget={dropIndex === index && draggedIndex !== index}
              labels={{
                moveDown: messages["Move down"],
                moveUp: messages["Move up"],
                remove: messages.Remove,
              }}
              onDragStart={function startDragging() {
                setDraggedIndex(index);
              }}
              onDragOver={function markTarget() {
                setDropIndex(index);
              }}
              onDrop={function dropImage() {
                if (draggedIndex !== null) collection.move(draggedIndex, index);
                setDraggedIndex(null);
                setDropIndex(null);
              }}
              onMove={function moveImage(toIndex) {
                collection.move(index, toIndex);
              }}
              onRemove={function removeImage() {
                collection.remove(image.id);
              }}
            />
          );
        })}
      </IosListSection>
      <div className="flex flex-col gap-4">
        <IosSegmentedControl
          label={messages.Layout}
          value={options.direction}
          options={combineDirections.map(function createOption(direction) {
            return { value: direction, label: messages[directionLabelKeys[direction]] };
          })}
          onChange={function changeDirection(direction) {
            updateOptions({ direction });
          }}
        />
        <IosListSection className="px-0" label={messages.Layout}>
          {options.direction === "grid" ? (
            <ToolNumberRow
              label={messages.Columns}
              min={1}
              max={maxFiles}
              step={1}
              value={options.columns}
              onChange={function changeColumns(columns) {
                updateOptions({ columns });
              }}
            />
          ) : null}
          <ToolSelectRow
            label={messages.Sizes}
            value={options.sizeMatching}
            options={sizeMatchings.map(function createOption(sizeMatching) {
              return { value: sizeMatching, label: messages[matchingLabelKeys[sizeMatching]] };
            })}
            onChange={function changeMatching(sizeMatching) {
              updateOptions({ sizeMatching });
            }}
          />
          <ToolSelectRow
            label={messages.Alignment}
            value={options.alignment}
            options={combineAlignments.map(function createOption(alignment) {
              return {
                value: alignment,
                label: messages[alignmentLabelKeys[options.direction][alignment]],
              };
            })}
            onChange={function changeAlignment(alignment) {
              updateOptions({ alignment });
            }}
          />
          <ToolSliderRow
            label={messages.Spacing}
            min={0}
            max={200}
            value={options.spacing}
            formatValue={formatPixels}
            onChange={function changeSpacing(spacing) {
              updateOptions({ spacing });
            }}
          />
          <ToolSliderRow
            label={messages.Padding}
            min={0}
            max={200}
            value={options.padding}
            formatValue={formatPixels}
            onChange={function changePadding(padding) {
              updateOptions({ padding });
            }}
          />
          <IosSwitchRow
            label={messages["Transparent background"]}
            checked={transparent}
            onCheckedChange={setTransparent}
          />
          {transparent ? null : (
            <ToolColorRow label={messages.Background} value={background} onChange={setBackground} />
          )}
        </IosListSection>
        <IosListSection className="px-0" header={messages.Output}>
          <OutputFormatRows
            formats={exportFormats}
            labels={{ format: messages.Format, quality: messages.Quality }}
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
      <IosFloatingActionBar>
        <button
          type="button"
          disabled={isExporting || bitmaps.length === 0 || collection.isLoading}
          className={cn(iosFilledButtonClassName, "pointer-events-auto w-full max-w-sm")}
          onClick={function startExport() {
            void exportCombined();
          }}
        >
          {isExporting ? messages["Processing…"] : messages.Download}
        </button>
      </IosFloatingActionBar>
    </div>
  );
}
