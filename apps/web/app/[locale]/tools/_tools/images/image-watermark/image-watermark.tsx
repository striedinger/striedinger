"use client";

import { PhotoIcon } from "@workspace/icons/photo-icon";
import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ImageFileItem } from "../editing-kit/batch-export";
import type { ImageWatermarkMessageKey } from "./image-watermark-messages";

import { IosFileDropZone } from "../../../../../../components/ios/ios-file-drop-zone";
import { ToolFilePicker } from "../../../../../../components/tools/tool-file-picker";
import { loadSourceImage } from "../editing-kit/canvas";
import { ImageDownloadBar } from "../editing-kit/image-download-bar";
import {
  createExportName,
  encodeCanvas,
  type ImageExportSettings,
} from "../editing-kit/image-export";
import { ImageExportSection } from "../editing-kit/image-export-section";
import { ImageFileStrip } from "../editing-kit/image-file-strip";
import { useBatchExport } from "../editing-kit/use-batch-export";
import { useImageBatch } from "../editing-kit/use-image-batch";
import { renderWatermark } from "./render-watermark";
import { defaultWatermarkSettings } from "./watermark-layout";
import { WatermarkPreview } from "./watermark-preview";
import { WatermarkSettingsSections } from "./watermark-settings-sections";

interface ImageWatermarkProps {
  messages: ToolMessages<ImageWatermarkMessageKey>;
}

/** Stamps a text watermark on one image or a batch, in one position or tiled across. */
export function ImageWatermark({ messages }: ImageWatermarkProps) {
  const batch = useImageBatch();
  const { items, selectedItem, source } = batch;
  const exporter = useBatchExport();
  const [settings, setSettings] = useState(function createSettings() {
    return { ...defaultWatermarkSettings, text: messages["© Your Name"] };
  });
  const [exportSettings, setExportSettings] = useState<ImageExportSettings>({
    format: "image/jpeg",
    quality: 92,
  });

  function exportItems(selection: readonly ImageFileItem[]) {
    void exporter.run(
      selection,
      async function renderItem(item) {
        const bitmap = await loadSourceImage(item.file);
        try {
          const canvas = renderWatermark(bitmap, bitmap, settings, 1);
          return {
            blob: await encodeCanvas(canvas, exportSettings),
            name: createExportName(item.file.name, "watermarked", exportSettings.format),
          };
        } finally {
          bitmap.close();
        }
      },
      "watermarked.zip",
    );
  }

  if (items.length === 0) {
    return (
      <ToolFilePicker
        accept="image/*"
        multiple
        icon={<PhotoIcon />}
        labels={{
          choose: messages["Choose Images"],
          title: messages["Add Images to Watermark"],
          description:
            messages[
              "Stamp your name or a notice on one image or a whole batch, in a corner or tiled across."
            ],
          drop: messages["Drop files to add them"],
          note: messages["Your files stay on this device."],
        }}
        onFiles={batch.add}
      />
    );
  }

  return (
    <div className="flex flex-col gap-6 pb-24">
      <div className="flex flex-col gap-3">
        {source ? (
          <WatermarkPreview
            label={messages["Watermarked image preview"]}
            settings={settings}
            source={source}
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
      <WatermarkSettingsSections messages={messages} settings={settings} onChange={setSettings} />
      <ImageExportSection
        header={messages.Export}
        labels={{ format: messages.Format, quality: messages.Quality }}
        settings={exportSettings}
        footer={
          items.length > 1 ? messages["Download ZIP watermarks every image the same way."] : null
        }
        onChange={setExportSettings}
      />
      {exporter.hasFailed ? (
        <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
          {messages["Something went wrong. Try again."]}
        </Text>
      ) : null}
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
