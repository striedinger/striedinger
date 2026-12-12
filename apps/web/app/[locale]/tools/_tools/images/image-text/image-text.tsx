"use client";
import type * as React from "react";

import { TextFormatIcon } from "@workspace/icons/text-format-icon";
import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { TextLayer } from "../editing-kit/text-layers";
import type { ImageTextMessageKey } from "./image-text-messages";
import type { ImageTextMode, ImageTextState } from "./image-text-state";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosFileDropZone } from "../../../../../../components/ios/ios-file-drop-zone";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";
import { ToolFilePicker } from "../../../../../../components/tools/tool-file-picker";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { ImageDownloadBar } from "../editing-kit/image-download-bar";
import {
  createExportName,
  encodeCanvas,
  type ImageExportSettings,
} from "../editing-kit/image-export";
import { ImageExportSection } from "../editing-kit/image-export-section";
import { TextLayerControls } from "../editing-kit/text-layer-controls";
import { createTextLayer } from "../editing-kit/text-layers";
import { useSourceImage } from "../editing-kit/use-source-image";
import { CaptionSettingsSection } from "./caption-settings-section";
import { ImageTextPreview } from "./image-text-preview";
import { defaultCaptionSettings, defaultMemeSettings } from "./image-text-state";
import { MemeSettingsSection } from "./meme-settings-section";
import { renderImageText } from "./render-image-text";

interface ImageTextProps {
  readonly messages: ToolMessages<ImageTextMessageKey>;
}

export function ImageText({ messages }: ImageTextProps): React.JSX.Element {
  const image = useSourceImage();
  const { source } = image;
  const [state, setState] = useState<ImageTextState>({
    caption: defaultCaptionSettings,
    layers: [],
    meme: defaultMemeSettings,
    mode: "meme",
  });
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>(null);
  const [exportSettings, setExportSettings] = useState<ImageExportSettings>({
    format: "image/jpeg",
    quality: 92,
  });
  const [isExporting, setIsExporting] = useState(false);
  const [exportFailed, setExportFailed] = useState(false);
  const selectedLayer = state.layers.find(function isSelected(layer) {
    return layer.id === selectedLayerId;
  });

  function openFiles(files: readonly File[]) {
    const [file] = files;
    if (!file) return;
    setExportFailed(false);
    void image.open(file);
  }

  function updateLayer(id: string, patch: Partial<TextLayer>) {
    setState(function applyPatch(current) {
      return {
        ...current,
        layers: current.layers.map(function patchLayer(layer) {
          return layer.id === id ? { ...layer, ...patch } : layer;
        }),
      };
    });
  }

  async function exportImage() {
    if (!source) return;
    setIsExporting(true);
    setExportFailed(false);
    try {
      const canvas = renderImageText(source.bitmap, source.bitmap, state, 1);
      const blob = await encodeCanvas(canvas, exportSettings);
      downloadBlob(blob, createExportName(source.name, state.mode, exportSettings.format));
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
          icon={<TextFormatIcon />}
          labels={{
            choose: messages["Choose Image"],
            title: messages["Open an Image"],
            description: messages["Make a meme, add a caption bar, or place styled text anywhere."],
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
        <ImageTextPreview
          label={messages["Image with text preview"]}
          layerLabel={messages["Text Layer"]}
          selectedLayerId={selectedLayerId}
          source={source}
          state={state}
          onMoveLayer={updateLayer}
          onSelectLayer={setSelectedLayerId}
        />
        <div className="flex items-center px-1">
          <ToolFileButton accept="image/*" label={messages["Choose Another"]} onFiles={openFiles} />
        </div>
      </div>
      <IosSegmentedControl<ImageTextMode>
        label={messages["Text Style"]}
        value={state.mode}
        options={[
          { value: "meme", label: messages.Meme },
          { value: "caption", label: messages.Caption },
          { value: "free", label: messages["Free Text"] },
        ]}
        onChange={function changeMode(mode) {
          setState({ ...state, mode });
        }}
      />
      {state.mode === "meme" ? (
        <MemeSettingsSection
          messages={messages}
          settings={state.meme}
          onChange={function changeMeme(meme) {
            setState({ ...state, meme });
          }}
        />
      ) : null}
      {state.mode === "caption" ? (
        <CaptionSettingsSection
          messages={messages}
          settings={state.caption}
          onChange={function changeCaption(caption) {
            setState({ ...state, caption });
          }}
        />
      ) : null}
      {state.mode === "free" ? (
        <>
          <IosListSection
            className="px-0"
            footer={messages["Drag text to move it, or select it to edit."]}
          >
            <li className="flex px-4 py-2.5">
              <button
                type="button"
                className={iosChipButtonClassName}
                onClick={function addLayer() {
                  const layer = createTextLayer(messages.Text, {
                    y: 0.5 + ((state.layers.length % 5) - 2) * 0.1,
                  });
                  setState({ ...state, layers: [...state.layers, layer] });
                  setSelectedLayerId(layer.id);
                }}
              >
                {messages["Add Text"]}
              </button>
            </li>
          </IosListSection>
          {selectedLayer ? (
            <TextLayerControls
              header={messages["Selected Text"]}
              layer={selectedLayer}
              messages={messages}
              onChange={function changeLayer(patch) {
                updateLayer(selectedLayer.id, patch);
              }}
              onDelete={function deleteLayer() {
                setState({
                  ...state,
                  layers: state.layers.filter(function keepLayer(layer) {
                    return layer.id !== selectedLayer.id;
                  }),
                });
                setSelectedLayerId(null);
              }}
            />
          ) : null}
        </>
      ) : null}
      <ImageExportSection
        header={messages.Export}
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
