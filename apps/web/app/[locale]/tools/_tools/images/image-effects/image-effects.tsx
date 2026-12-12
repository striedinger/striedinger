"use client";
import type * as React from "react";

import { SparklesIcon } from "@workspace/icons/sparkles-icon";
import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ImageFileItem } from "../editing-kit/batch-export";
import type { EffectValues, ImageEffectId } from "../editing-kit/image-effect-catalog";
import type { ImageEffectsMessageKey } from "./image-effects-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosFileDropZone } from "../../../../../../components/ios/ios-file-drop-zone";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolFilePicker } from "../../../../../../components/tools/tool-file-picker";
import { createThumbnailBase } from "../editing-kit/create-thumbnail-base";
import { effectLabelKeys } from "../editing-kit/effect-labels";
import { EffectThumbnail } from "../editing-kit/effect-thumbnail";
import { ImageDownloadBar } from "../editing-kit/image-download-bar";
import { getDefaultEffectValues, imageEffectIds } from "../editing-kit/image-effect-catalog";
import {
  createExportName,
  encodeCanvas,
  type ImageExportSettings,
} from "../editing-kit/image-export";
import { ImageExportSection } from "../editing-kit/image-export-section";
import { ImageFileStrip } from "../editing-kit/image-file-strip";
import { useBatchExport } from "../editing-kit/use-batch-export";
import { useImageBatch } from "../editing-kit/use-image-batch";
import { EffectComparePreview } from "./effect-compare-preview";
import { EffectParamRows } from "./effect-param-rows";
import { renderEffectFile } from "./render-effect-file";

interface ImageEffectsProps {
  readonly messages: ToolMessages<ImageEffectsMessageKey>;
}

const thumbnailSide = 160;

export function ImageEffects({ messages }: ImageEffectsProps): React.JSX.Element {
  const batch = useImageBatch();
  const { items, selectedItem, source } = batch;
  const exporter = useBatchExport();
  const [effect, setEffect] = useState<ImageEffectId>("noir");
  const [valuesByEffect, setValuesByEffect] = useState<
    Partial<Record<ImageEffectId, EffectValues>>
  >({});
  const [exportSettings, setExportSettings] = useState<ImageExportSettings>({
    format: "image/jpeg",
    quality: 90,
  });
  const values = valuesByEffect[effect] ?? getDefaultEffectValues(effect);

  function exportItems(selection: readonly ImageFileItem[]) {
    void exporter.run(
      selection,
      async function renderItem(item) {
        const canvas = await renderEffectFile(item.file, effect, values);
        return {
          blob: await encodeCanvas(canvas, exportSettings),
          name: createExportName(item.file.name, effect, exportSettings.format),
        };
      },
      "effects.zip",
    );
  }

  if (items.length === 0) {
    return (
      <ToolFilePicker
        accept="image/*"
        multiple
        icon={<SparklesIcon />}
        labels={{
          choose: messages["Choose Images"],
          title: messages["Add Photos for Effects"],
          description:
            messages["Pick a look or effect, tune it, and apply it to one image or a whole batch."],
          drop: messages["Drop files to add them"],
          note: messages["Your files stay on this device."],
        }}
        onFiles={batch.add}
      />
    );
  }

  const thumbnailBase = source ? createThumbnailBase(source.preview, thumbnailSide) : null;
  const thumbnailScale = source
    ? thumbnailSide / Math.min(source.bitmap.width, source.bitmap.height)
    : 1;

  return (
    <div className="flex flex-col gap-6 pb-24">
      <div className="flex flex-col gap-3">
        {source ? (
          <EffectComparePreview
            effect={effect}
            source={source}
            values={values}
            labels={{
              after: messages.After,
              before: messages.Before,
              compare: messages.Compare,
              preview: messages["Before and after"],
            }}
          />
        ) : null}
        {batch.hasError ? (
          <Text role="alert" className="px-1 text-ios-footnote text-ios-red">
            {messages["This file could not be read."]}
          </Text>
        ) : null}
        <ImageFileStrip
          items={items}
          selectedId={selectedItem?.id}
          labels={{ addMore: messages["Add More"], clear: messages.Clear, remove: messages.Remove }}
          onAdd={batch.add}
          onClear={batch.clear}
          onRemove={batch.remove}
          onSelect={batch.select}
        />
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
        <IosListSection className="px-0" header={messages.Effects}>
          <li className="px-3 py-3">
            {thumbnailBase ? (
              <ul className="m-0 grid list-none grid-cols-3 gap-2 p-0 sm:grid-cols-5">
                {imageEffectIds.map(function renderEffect(id) {
                  return (
                    <EffectThumbnail
                      key={id}
                      base={thumbnailBase}
                      effect={id}
                      scale={thumbnailScale}
                      label={messages[effectLabelKeys[id]]}
                      isSelected={id === effect}
                      onSelect={function selectEffect() {
                        setEffect(id);
                      }}
                    />
                  );
                })}
              </ul>
            ) : (
              <Text
                aria-live="polite"
                aria-atomic="true"
                className="py-8 text-center text-ios-footnote text-ios-secondary-label"
              >
                {messages["Processing…"]}
              </Text>
            )}
          </li>
        </IosListSection>
        <div className="flex min-w-0 flex-col gap-4">
          <IosListSection className="px-0" header={messages[effectLabelKeys[effect]]}>
            <EffectParamRows
              effect={effect}
              messages={messages}
              values={values}
              onChange={function changeValues(next) {
                setValuesByEffect({ ...valuesByEffect, [effect]: next });
              }}
            />
            <li className="flex justify-end px-4 py-2">
              <button
                type="button"
                className={iosChipButtonClassName}
                onClick={function resetValues() {
                  setValuesByEffect({
                    ...valuesByEffect,
                    [effect]: getDefaultEffectValues(effect),
                  });
                }}
              >
                {messages.Reset}
              </button>
            </li>
          </IosListSection>
          <ImageExportSection
            header={messages.Export}
            labels={{ format: messages.Format, quality: messages.Quality }}
            settings={exportSettings}
            footer={
              items.length > 1 ? messages["Download ZIP applies the effect to every image."] : null
            }
            onChange={setExportSettings}
          />
          {exporter.hasFailed ? (
            <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
              {messages["Something went wrong. Try again."]}
            </Text>
          ) : null}
        </div>
      </div>
      <IosFileDropZone label={messages["Drop files to add them"]} onFiles={batch.add} />
      <ImageDownloadBar
        disabled={!selectedItem}
        isBusy={exporter.progress !== null}
        progress={exporter.progress}
        labels={{
          download: messages.Download,
          downloadZip: messages["Download ZIP"],
          processing: messages["Processing…"],
          processingCount: messages["Processing {done} of {total}…"],
        }}
        onDownload={function downloadSelected() {
          if (selectedItem) exportItems([selectedItem]);
        }}
        onDownloadZip={
          items.length > 1
            ? function downloadAll() {
                exportItems(items);
              }
            : undefined
        }
      />
    </div>
  );
}
