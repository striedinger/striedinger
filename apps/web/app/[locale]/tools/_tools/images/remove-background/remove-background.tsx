"use client";

import { PhotoIcon } from "@workspace/icons/photo-icon";
import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { BackgroundMode } from "./background-removal";
import type { RemoveBackgroundMessageKey } from "./remove-background-messages";

import { IosFileDropZone } from "../../../../../../components/ios/ios-file-drop-zone";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";
import { ToolFilePicker } from "../../../../../../components/tools/tool-file-picker";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { ImageDownloadBar } from "../editing-kit/image-download-bar";
import { createExportName, defaultExportSettings, encodeCanvas } from "../editing-kit/image-export";
import { ImageExportSection } from "../editing-kit/image-export-section";
import { useSourceImage } from "../editing-kit/use-source-image";
import { BackgroundPreview } from "./background-preview";
import { defaultRemoveBackgroundSettings } from "./background-removal";
import { BackgroundSettingsSection } from "./background-settings-section";
import { renderBackgroundRemoval } from "./render-background-removal";

interface RemoveBackgroundProps {
  messages: ToolMessages<RemoveBackgroundMessageKey>;
}

const modeDescriptionKeys = {
  plain:
    "Removes the backdrop around the subject and keeps similar colors inside it, such as white eyes on a white wall.",
  color: "Removes every pixel close to the chosen color, including inside letters and shapes.",
  ink: "Keeps dark ink and pen strokes from a scan or photo of paper.",
  chroma: "Removes a green or blue screen and the color it reflects onto the subject.",
} as const satisfies Record<BackgroundMode, RemoveBackgroundMessageKey>;

/** Makes plain, single-color, paper, or green-screen backgrounds transparent. */
export function RemoveBackground({ messages }: RemoveBackgroundProps) {
  const image = useSourceImage();
  const { source } = image;
  const [settings, setSettings] = useState(defaultRemoveBackgroundSettings);
  const [trim, setTrim] = useState(false);
  const [isPicking, setIsPicking] = useState(false);
  const [exportSettings, setExportSettings] = useState(defaultExportSettings);
  const [isExporting, setIsExporting] = useState(false);
  const [exportFailed, setExportFailed] = useState(false);

  function openFiles(files: File[]) {
    const [file] = files;
    if (!file) return;
    setExportFailed(false);
    setIsPicking(false);
    void image.open(file);
  }

  function changeMode(mode: BackgroundMode) {
    setIsPicking(false);
    setTrim(mode === "ink" ? true : trim);
    setSettings({
      ...settings,
      mode,
      backgroundColor:
        mode === "color" ? (settings.backgroundColor ?? "#ffffff") : settings.backgroundColor,
      tolerance: mode === "chroma" ? 24 : defaultRemoveBackgroundSettings.tolerance,
    });
  }

  async function exportImage() {
    if (!source) return;
    setIsExporting(true);
    setExportFailed(false);
    try {
      const canvas = await renderBackgroundRemoval(source.bitmap, source.bitmap, settings, 1, trim);
      const blob = await encodeCanvas(canvas, exportSettings);
      downloadBlob(blob, createExportName(source.name, "transparent", exportSettings.format));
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
            title: messages["Open an Image"],
            description:
              messages["Make plain, white, green-screen, or paper backgrounds transparent."],
            drop: messages["Drop files to add them"],
            note: messages["Your files stay on this device."],
          }}
          onFiles={openFiles}
        />
        {image.hasError ? (
          <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
            {messages["This file could not be read."]}
          </Text>
        ) : null}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6 pb-24">
      <div className="flex flex-col gap-3">
        <BackgroundPreview
          isPicking={isPicking}
          label={messages["Image with transparent background"]}
          pickLabel={messages["Pick from Image"]}
          settings={settings}
          source={source}
          trim={trim}
          onPick={function pickColor(color) {
            setIsPicking(false);
            setSettings(
              settings.mode === "chroma"
                ? { ...settings, chromaColor: color }
                : { ...settings, backgroundColor: color },
            );
          }}
        />
        <div className="flex items-center px-1">
          <ToolFileButton accept="image/*" label={messages["Choose Another"]} onFiles={openFiles} />
        </div>
      </div>
      <IosListSection className="px-0" footer={messages[modeDescriptionKeys[settings.mode]]}>
        <ToolSelectRow<BackgroundMode>
          label={messages["Background Type"]}
          value={settings.mode}
          options={[
            { value: "plain", label: messages["Plain Background"] },
            { value: "color", label: messages["Matching Color"] },
            { value: "ink", label: messages["Signature or Ink"] },
            { value: "chroma", label: messages["Chroma Key"] },
          ]}
          onChange={changeMode}
        />
      </IosListSection>
      <BackgroundSettingsSection
        isPicking={isPicking}
        messages={messages}
        settings={settings}
        trim={trim}
        onChange={setSettings}
        onPickingChange={setIsPicking}
        onTrimChange={setTrim}
      />
      <ImageExportSection
        header={messages.Export}
        formats={["image/png", "image/webp"]}
        labels={{ format: messages.Format, quality: messages.Quality }}
        settings={exportSettings}
        onChange={setExportSettings}
      />
      {exportFailed ? (
        <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
          {messages["Something went wrong. Try again."]}
        </Text>
      ) : null}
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
