"use client";
import type * as React from "react";

import { PhotoIcon } from "@workspace/icons/photo-icon";
import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ImageRedactMessageKey } from "./image-redact-messages";
import type { RedactTool } from "./redact-preview";
import type { RedactRegion, RedactSettings, RedactShape } from "./redact-regions";

import { IosFileDropZone } from "../../../../../../components/ios/ios-file-drop-zone";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";
import { ToolFilePicker } from "../../../../../../components/tools/tool-file-picker";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { createCanvas, getContext2d } from "../editing-kit/canvas";
import { formatPercent } from "../editing-kit/format-values";
import { ImageDownloadBar } from "../editing-kit/image-download-bar";
import { createExportName, defaultExportSettings, encodeCanvas } from "../editing-kit/image-export";
import { ImageExportSection } from "../editing-kit/image-export-section";
import { useSourceImage } from "../editing-kit/use-source-image";
import { RedactPreview } from "./redact-preview";
import { RedactRegionList } from "./redact-region-list";
import { defaultRedactSettings } from "./redact-regions";
import { RedactSettingsSection } from "./redact-settings-section";
import { burnRedactions } from "./render-redactions";

interface ImageRedactProps {
  readonly messages: ToolMessages<ImageRedactMessageKey>;
}

export function ImageRedact({ messages }: ImageRedactProps): React.JSX.Element {
  const image = useSourceImage();
  const { source } = image;
  const [regions, setRegions] = useState<RedactRegion[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [defaultSettings, setDefaultSettings] = useState(defaultRedactSettings);
  const [tool, setTool] = useState<RedactTool>("rect");
  const [brushPercent, setBrushPercent] = useState(4);
  const [exportSettings, setExportSettings] = useState(defaultExportSettings);
  const [isExporting, setIsExporting] = useState(false);
  const [exportFailed, setExportFailed] = useState(false);
  const selectedRegion = regions.find(function isSelected(region) {
    return region.id === selectedId;
  });

  function openFiles(files: readonly File[]) {
    const [file] = files;
    if (!file) return;
    setRegions([]);
    setSelectedId(null);
    setExportFailed(false);
    void image.open(file);
  }

  function updateRegion(id: string, patch: Partial<RedactRegion>) {
    setRegions(function applyPatch<Item extends RedactRegion>(current: readonly Readonly<Item>[]) {
      return current.map(function patchRegion(region) {
        return region.id === id ? { ...region, ...patch } : region;
      });
    });
  }

  function changeSettings(settings: RedactSettings) {
    if (selectedRegion) updateRegion(selectedRegion.id, { settings });
    setDefaultSettings(settings);
  }

  async function exportImage() {
    if (!source) return;
    setIsExporting(true);
    setExportFailed(false);
    try {
      const canvas = createCanvas(source.bitmap.width, source.bitmap.height);
      getContext2d(canvas).drawImage(source.bitmap, 0, 0);
      await burnRedactions(canvas, regions, source.bitmap, 1);
      const blob = await encodeCanvas(canvas, exportSettings);
      downloadBlob(blob, createExportName(source.name, "redacted", exportSettings.format));
    } catch {
      setExportFailed(true);
    } finally {
      setIsExporting(false);
    }
  }

  if (!source) {
    return (
      <div className="flex flex-col gap-3">
        <ToolFilePicker
          accept="image/*"
          icon={<PhotoIcon />}
          labels={{
            choose: messages["Choose Image"],
            title: messages["Open an Image to Redact"],
            description:
              messages["Cover faces, names, and numbers with blur, pixels, or a solid box."],
            drop: messages["Drop files to add them"],
            note: messages["Your files stay on this device."],
          }}
          onFiles={openFiles}
        />
        {image.isLoading ? (
          <Text
            aria-live="polite"
            aria-atomic="true"
            className="px-5 text-ios-footnote text-ios-secondary-label"
          >
            {messages["Processing…"]}
          </Text>
        ) : null}
        {image.hasError ? (
          <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
            {messages["This file could not be read."]}
          </Text>
        ) : null}
      </div>
    );
  }

  const shortSide = Math.min(source.bitmap.width, source.bitmap.height);
  const activeSettings = selectedRegion?.settings ?? defaultSettings;

  return (
    <div className="grid gap-6 pb-24 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
      <div className="flex min-w-0 flex-col gap-3 lg:sticky lg:top-2">
        <RedactPreview
          brushSize={(brushPercent / 100) * shortSide}
          label={messages["Redacted image preview"]}
          messages={messages}
          regions={regions}
          selectedId={selectedId}
          source={source}
          tool={tool}
          getRegionLabel={function getRegionLabel(index) {
            return formatMessage(messages["Area {number}"], { number: index + 1 });
          }}
          onChangeRegion={function changeShape(id, shape) {
            updateRegion(id, { shape });
          }}
          onCreateRegion={function createRegion(shape: RedactShape) {
            const region = { id: crypto.randomUUID(), settings: defaultSettings, shape };
            setRegions([...regions, region]);
            setSelectedId(region.id);
          }}
          onDeleteRegion={function deleteRegion(id) {
            setRegions(
              regions.filter(function keepRegion(region) {
                return region.id !== id;
              }),
            );
            setSelectedId(null);
          }}
          onSelectRegion={setSelectedId}
        />
        <div className="flex items-center justify-between gap-2 px-1">
          <ToolFileButton accept="image/*" label={messages["Choose Another"]} onFiles={openFiles} />
        </div>
      </div>
      <div className="flex min-w-0 flex-col gap-4">
        <IosListSection
          className="px-0"
          header={messages["Drawing Tool"]}
          footer={
            tool === "rect"
              ? messages[
                  "Drag over the image to cover an area. Drag a box to move it, or its handles to resize it."
                ]
              : messages["Paint over the areas to cover."]
          }
        >
          <li className="relative px-4 py-2.5">
            <IosSegmentedControl<RedactTool>
              label={messages["Drawing Tool"]}
              value={tool}
              options={[
                { value: "rect", label: messages.Rectangle },
                { value: "brush", label: messages.Brush },
              ]}
              onChange={setTool}
            />
          </li>
          {tool === "brush" ? (
            <ToolSliderRow
              label={messages["Brush Size"]}
              min={1}
              max={15}
              step={0.5}
              value={brushPercent}
              formatValue={formatPercent}
              onChange={setBrushPercent}
            />
          ) : null}
        </IosListSection>
        <RedactSettingsSection
          canApplyToAll={regions.length > 1}
          footer={selectedRegion ? messages["Changes apply to the selected area."] : null}
          messages={messages}
          settings={activeSettings}
          onApplyToAll={function applyToAll() {
            setRegions(
              regions.map(function applySettings(region) {
                return { ...region, settings: activeSettings };
              }),
            );
          }}
          onChange={changeSettings}
        />
        <RedactRegionList
          messages={messages}
          regions={regions}
          selectedId={selectedId}
          onClear={function clearRegions() {
            setRegions([]);
            setSelectedId(null);
          }}
          onDelete={function deleteRegion(id) {
            setRegions(
              regions.filter(function keepRegion(region) {
                return region.id !== id;
              }),
            );
            if (selectedId === id) setSelectedId(null);
          }}
          onSelect={setSelectedId}
        />
        <ImageExportSection
          header={messages.Export}
          labels={{ format: messages.Format, quality: messages.Quality }}
          settings={exportSettings}
          footer={
            messages[
              "The export flattens every area into the pixels. Use a solid box for text that must stay unreadable."
            ]
          }
          onChange={setExportSettings}
        />
        {exportFailed ? (
          <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
            {messages["Something went wrong. Try again."]}
          </Text>
        ) : null}
      </div>
      <IosFileDropZone label={messages["Drop files to add them"]} onFiles={openFiles} />
      <ImageDownloadBar
        isBusy={isExporting}
        labels={{ download: messages.Download, processing: messages["Processing…"] }}
        onDownload={function startExport() {
          void exportImage();
        }}
      />
    </div>
  );
}
