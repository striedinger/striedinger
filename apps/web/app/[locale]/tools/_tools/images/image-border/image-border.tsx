"use client";

import { PhotoIcon } from "@workspace/icons/photo-icon";
import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ImageFileItem } from "../editing-kit/batch-export";
import type { ImageBorderMessageKey } from "./image-border-messages";

import { IosFileDropZone } from "../../../../../../components/ios/ios-file-drop-zone";
import { ToolFilePicker } from "../../../../../../components/tools/tool-file-picker";
import { loadSourceImage } from "../editing-kit/canvas";
import { ImageDownloadBar } from "../editing-kit/image-download-bar";
import { createExportName, defaultExportSettings, encodeCanvas } from "../editing-kit/image-export";
import { ImageExportSection } from "../editing-kit/image-export-section";
import { ImageFileStrip } from "../editing-kit/image-file-strip";
import { useBatchExport } from "../editing-kit/use-batch-export";
import { useImageBatch } from "../editing-kit/use-image-batch";
import { defaultFrameSettings } from "./frame-layout";
import { FramePreview } from "./frame-preview";
import { FrameSettingsSections } from "./frame-settings-sections";
import { renderFrame } from "./render-frame";

interface ImageBorderProps {
  messages: ToolMessages<ImageBorderMessageKey>;
}

/** Frames one image or a batch with padding, borders, rounded corners, circles, and shadows. */
export function ImageBorder({ messages }: ImageBorderProps) {
  const batch = useImageBatch();
  const { items, selectedItem, source } = batch;
  const exporter = useBatchExport();
  const [settings, setSettings] = useState(defaultFrameSettings);
  const [exportSettings, setExportSettings] = useState(defaultExportSettings);

  function exportItems(selection: readonly ImageFileItem[]) {
    void exporter.run(
      selection,
      async function renderItem(item) {
        const bitmap = await loadSourceImage(item.file);
        try {
          const canvas = renderFrame(bitmap, bitmap, settings, 1);
          return {
            blob: await encodeCanvas(canvas, exportSettings),
            name: createExportName(item.file.name, "framed", exportSettings.format),
          };
        } finally {
          bitmap.close();
        }
      },
      "framed.zip",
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
          title: messages["Add Photos to Frame"],
          description:
            messages[
              "Add padding, borders, rounded corners, a circle crop, or a shadow to one image or many."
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
          <FramePreview
            label={messages["Framed image preview"]}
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
      <FrameSettingsSections messages={messages} settings={settings} onChange={setSettings} />
      <ImageExportSection
        header={messages.Export}
        labels={{ format: messages.Format, quality: messages.Quality }}
        settings={exportSettings}
        footer={
          items.length > 1
            ? messages["Download ZIP frames every image the same way."]
            : messages["PNG and WebP keep transparent corners and backgrounds."]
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
