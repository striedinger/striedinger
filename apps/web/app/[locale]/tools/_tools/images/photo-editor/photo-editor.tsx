"use client";
import type * as React from "react";

import { PhotoIcon } from "@workspace/icons/photo-icon";
import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { TextLayer } from "../editing-kit/text-layers";
import type { PhotoEditorMessageKey } from "./photo-editor-messages";
import type { MarkupTool, PhotoEditorTab } from "./photo-preview";

import { IosFileDropZone } from "../../../../../../components/ios/ios-file-drop-zone";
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
import { createTextLayer } from "../editing-kit/text-layers";
import { useSourceImage } from "../editing-kit/use-source-image";
import { AdjustPanel } from "./adjust-panel";
import { CropPanel } from "./crop-panel";
import { createHistory, recordChange, redo, undo } from "./edit-history";
import { FiltersPanel } from "./filters-panel";
import { MarkupPanel } from "./markup-panel";
import {
  createCropForAspect,
  emptyAnnotations,
  flipPhoto,
  getCropAspect,
  getFrameSize,
  initialGeometry,
  initialLook,
  rotateQuarter,
  type Annotations,
  type CropAspectId,
} from "./photo-edit-state";
import { PhotoPreview } from "./photo-preview";
import { renderPhotoExport } from "./render-photo";

interface PhotoEditorProps {
  readonly messages: ToolMessages<PhotoEditorMessageKey>;
}

export function PhotoEditor({ messages }: PhotoEditorProps): React.JSX.Element {
  const image = useSourceImage();
  const { source } = image;
  const [geometry, setGeometry] = useState(initialGeometry);
  const [cropAspect, setCropAspect] = useState<CropAspectId>("free");
  const [look, setLook] = useState(initialLook);
  const [history, setHistory] = useState(function createInitialHistory() {
    return createHistory<Annotations>(emptyAnnotations);
  });
  const [tab, setTab] = useState<PhotoEditorTab>("adjust");
  const [markupTool, setMarkupTool] = useState<MarkupTool>("draw");
  const [brush, setBrush] = useState({ color: "#ff3b30", width: 1.2 });
  const [selectedTextId, setSelectedTextId] = useState<string | null>(null);
  const [exportSettings, setExportSettings] = useState<ImageExportSettings>({
    format: "image/jpeg",
    quality: 92,
  });
  const [isExporting, setIsExporting] = useState(false);
  const [exportFailed, setExportFailed] = useState(false);
  const annotations = history.present;
  const selectedText = annotations.texts.find(function isSelected(text) {
    return text.id === selectedTextId;
  });

  function resetEdits() {
    setGeometry(initialGeometry);
    setCropAspect("free");
    setLook(initialLook);
    setHistory(createHistory<Annotations>(emptyAnnotations));
    setSelectedTextId(null);
    setExportFailed(false);
  }

  function openFiles(files: readonly File[]) {
    const [file] = files;
    if (!file) return;
    resetEdits();
    void image.open(file);
  }

  function changeAnnotations(next: Annotations, key: string | null = null) {
    setHistory(function recordAnnotations(current) {
      return recordChange(current, next, key);
    });
  }

  function updateText(id: string, patch: Partial<TextLayer>, key: string) {
    changeAnnotations(
      {
        ...annotations,
        texts: annotations.texts.map(function applyPatch(text) {
          return text.id === id ? { ...text, ...patch } : text;
        }),
      },
      `${key}:${id}`,
    );
  }

  async function exportPhoto() {
    if (!source) return;
    setIsExporting(true);
    setExportFailed(false);
    try {
      const canvas = await renderPhotoExport(source.bitmap, geometry, look, annotations);
      const blob = await encodeCanvas(canvas, exportSettings);
      downloadBlob(blob, createExportName(source.name, "edited", exportSettings.format));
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
            title: messages["Open a Photo"],
            description:
              messages["JPEG, PNG, WebP, GIF, AVIF, and HEIC where your browser supports it"],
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

  const frame = getFrameSize(source.bitmap, geometry);

  return (
    <div className="grid gap-6 pb-24 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
      <div className="flex min-w-0 flex-col gap-3 lg:sticky lg:top-2">
        <PhotoPreview
          annotations={annotations}
          brush={brush}
          cropAspect={getCropAspect(cropAspect, frame)}
          geometry={geometry}
          look={look}
          markupTool={markupTool}
          messages={messages}
          selectedTextId={selectedTextId}
          source={source}
          tab={tab}
          onAddStroke={function addStroke(stroke) {
            changeAnnotations({ ...annotations, strokes: [...annotations.strokes, stroke] });
          }}
          onCropChange={function changeCrop(crop) {
            setGeometry({ ...geometry, crop });
          }}
          onMoveText={function moveText(id, center) {
            updateText(id, center, "move");
          }}
          onSelectText={setSelectedTextId}
        />
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <ToolFileButton accept="image/*" label={messages["Choose Another"]} onFiles={openFiles} />
          <button
            type="button"
            className="flex h-8 items-center px-2 text-ios-subheadline text-ios-tint outline-none active:opacity-60"
            onClick={resetEdits}
          >
            {messages["Reset All"]}
          </button>
        </div>
        {image.hasError ? (
          <Text role="alert" className="px-1 text-ios-footnote text-ios-red">
            {messages["This file could not be read."]}
          </Text>
        ) : null}
      </div>
      <div className="flex min-w-0 flex-col gap-4">
        <IosSegmentedControl<PhotoEditorTab>
          label={messages["Editing Tools"]}
          value={tab}
          options={[
            { value: "crop", label: messages.Crop },
            { value: "adjust", label: messages.Adjust },
            { value: "filters", label: messages.Filters },
            { value: "markup", label: messages.Markup },
          ]}
          onChange={setTab}
        />
        {tab === "crop" ? (
          <CropPanel
            aspect={cropAspect}
            messages={messages}
            straighten={geometry.straighten}
            onAspectChange={function changeAspect(aspect) {
              setCropAspect(aspect);
              setGeometry({
                ...geometry,
                crop: createCropForAspect(source.bitmap, geometry, aspect),
              });
            }}
            onFlip={function flip(axis) {
              setGeometry(flipPhoto(source.bitmap, geometry, axis));
            }}
            onResetCrop={function resetCrop() {
              setCropAspect("free");
              setGeometry({ ...geometry, crop: null, straighten: 0 });
            }}
            onRotate={function rotate(direction) {
              setCropAspect("free");
              setGeometry(rotateQuarter(geometry, direction));
            }}
            onStraightenChange={function straighten(degrees) {
              setGeometry({ ...geometry, straighten: degrees });
            }}
          />
        ) : null}
        {tab === "adjust" ? (
          <AdjustPanel look={look} messages={messages} onChange={setLook} />
        ) : null}
        {tab === "filters" ? (
          <FiltersPanel
            geometry={geometry}
            look={look}
            messages={messages}
            source={source}
            onChange={setLook}
          />
        ) : null}
        {tab === "markup" ? (
          <MarkupPanel
            brush={brush}
            canRedo={history.future.length > 0}
            canUndo={history.past.length > 0}
            hasMarkup={annotations.strokes.length > 0 || annotations.texts.length > 0}
            messages={messages}
            selectedText={selectedText}
            tool={markupTool}
            onAddText={function addText() {
              const text = createTextLayer(messages.Text, {
                y: 0.5 + ((annotations.texts.length % 5) - 2) * 0.08,
              });
              changeAnnotations({ ...annotations, texts: [...annotations.texts, text] });
              setSelectedTextId(text.id);
            }}
            onBrushChange={setBrush}
            onClear={function clearMarkup() {
              changeAnnotations(emptyAnnotations);
              setSelectedTextId(null);
            }}
            onDeleteText={function deleteText(id) {
              changeAnnotations({
                ...annotations,
                texts: annotations.texts.filter(function keepText(text) {
                  return text.id !== id;
                }),
              });
              setSelectedTextId(null);
            }}
            onRedo={function redoMarkup() {
              setHistory(redo);
            }}
            onTextChange={function changeText(id, patch) {
              updateText(id, patch, Object.keys(patch).join(","));
            }}
            onToolChange={setMarkupTool}
            onUndo={function undoMarkup() {
              setHistory(undo);
            }}
          />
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
      </div>
      <IosFileDropZone label={messages["Drop files to add them"]} onFiles={openFiles} />
      <ImageDownloadBar
        isBusy={isExporting}
        labels={{
          download: messages.Download,
          processing: messages["Processing…"],
        }}
        onDownload={function startExport() {
          void exportPhoto();
        }}
      />
    </div>
  );
}
