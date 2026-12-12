"use client";
import type * as React from "react";

import { DownloadIcon } from "@workspace/icons/download-icon";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useRef, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { FrameSettings } from "./draw-resized-image";
import type { SocialImageResizerMessageKey } from "./social-image-resizer-messages";

import {
  iosChipButtonClassName,
  iosFilledButtonClassName,
} from "../../../../../../components/ios/ios-button-styles";
import { IosFloatingActionBar } from "../../../../../../components/ios/ios-floating-action-bar";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolColorRow } from "../../../../../../components/tools/tool-color-row";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolPreviewSurface } from "../../../../../../components/tools/tool-preview-surface";
import { ToolSelectionCheckbox } from "../../../../../../components/tools/tool-selection-checkbox";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { processBatch } from "../../../../../../lib/batch";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { createZip } from "../../../../../../lib/tools/create-zip";
import { canvasToBlob } from "../../../../../../lib/tools/images";
import { SafeZoneOverlay } from "../shared/safe-zone-overlay";
import { findSocialSize, socialSizes, type SocialSize } from "../shared/social-sizes";
import { drawFramedImage } from "./draw-resized-image";
import { FocusDragSurface } from "./focus-drag-surface";

interface PlatformResizerProps {
  readonly baseName: string;
  readonly messages: ToolMessages<SocialImageResizerMessageKey>;
  readonly photo: ImageBitmap;
}

const defaultFrameSettings: FrameSettings = {
  fill: "blur",
  fillColor: "#ffffff",
  fit: "cover",
  focusX: 0.5,
  focusY: 0.5,
  zoom: 1,
};

function formatZoom(value: number) {
  return `${value.toFixed(2)}×`;
}

function renderFrame(photo: ImageBitmap, size: SocialSize, settings: FrameSettings) {
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas is unavailable.");
  drawFramedImage(context, photo, size, settings);
  return canvasToBlob(canvas, "image/jpeg", 0.92);
}

export function PlatformResizer({
  baseName,
  messages,
  photo,
}: PlatformResizerProps): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [previewId, setPreviewId] = useState("instagram-square");
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(
    new Set(["instagram-square", "instagram-portrait", "instagram-story"]),
  );
  const [settings, setSettings] = useState<FrameSettings>(defaultFrameSettings);
  const [showSafeAreas, setShowSafeAreas] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const previewSize = findSocialSize(previewId);
  const selectedSizes = socialSizes.filter(function isSelected(size) {
    return selectedIds.has(size.id);
  });

  useEffect(
    function drawPreview(): (() => void) | undefined {
      const context = canvasRef.current?.getContext("2d");
      if (!context) return undefined;
      const frame = requestAnimationFrame(function paint() {
        drawFramedImage(context, photo, previewSize, settings);
      });
      return function cancelPaint() {
        cancelAnimationFrame(frame);
      };
    },
    [photo, previewSize, settings],
  );

  function updateSettings(changes: Partial<FrameSettings>) {
    setSettings(function merge(current) {
      return { ...current, ...changes };
    });
  }

  function toggleSize(id: string) {
    setSelectedIds(function toggle(current) {
      const updated = new Set(current);
      if (updated.has(id)) updated.delete(id);
      else updated.add(id);
      return updated;
    });
  }

  function fileNameFor(size: SocialSize) {
    return `${baseName}-${size.id}-${size.width}x${size.height}.jpg`;
  }

  async function saveImages() {
    setIsSaving(true);
    setError(null);
    try {
      const [onlySize] = selectedSizes;
      if (selectedSizes.length === 1 && onlySize) {
        downloadBlob(await renderFrame(photo, onlySize, settings), fileNameFor(onlySize));
        return;
      }
      const entries = [];
      for await (const size of processBatch(selectedSizes)) {
        entries.push({ name: fileNameFor(size), data: await renderFrame(photo, size, settings) });
      }
      downloadBlob(await createZip(entries), `${baseName}-social.zip`);
    } catch {
      setError(messages["Something went wrong. Try again."]);
    } finally {
      setIsSaving(false);
    }
  }

  const hasZones = showSafeAreas && previewSize.zones.length > 0;

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-start">
      <div className="flex flex-col gap-3 lg:sticky lg:top-4">
        <ToolPreviewSurface className="flex items-center justify-center p-4">
          <div
            className="relative w-full overflow-hidden rounded-ios-sm shadow-ios-raised"
            style={{
              aspectRatio: `${previewSize.width} / ${previewSize.height}`,
              maxWidth: `min(100%, calc(60vh * ${previewSize.width / previewSize.height}))`,
            }}
          >
            <FocusDragSurface
              label={messages["Photo position"]}
              focusX={settings.focusX}
              focusY={settings.focusY}
              onFocus={function moveFocus(focusX, focusY) {
                updateSettings({ focusX, focusY });
              }}
            >
              <canvas
                ref={canvasRef}
                width={previewSize.width}
                height={previewSize.height}
                aria-label={messages.Preview}

                className="block size-full"
              >
                {messages.Preview}
              </canvas>
              {hasZones ? (
                <SafeZoneOverlay
                  width={previewSize.width}
                  height={previewSize.height}
                  zones={previewSize.zones}
                  labels={messages}
                />
              ) : null}
            </FocusDragSurface>
          </div>
        </ToolPreviewSurface>
        <p className="px-4 text-ios-footnote text-ios-secondary-label">
          {messages["Drag the photo or use the arrow keys to choose what stays in view."]}
          {hasZones
            ? ` ${messages["Red areas are covered by the app; yellow outlines show what stays visible."]}`
            : null}
        </p>
        {error === null ? null : (
          <p role="alert" className="px-4 text-ios-footnote text-ios-red">
            {error}
          </p>
        )}
      </div>
      <div className="flex flex-col gap-6">
        <IosListSection className="px-0" header={messages.Fit}>
          <li className="px-4 py-2.5">
            <IosSegmentedControl
              label={messages.Fit}
              value={settings.fit}
              options={[
                { value: "cover", label: messages["Fill Frame"] },
                { value: "contain", label: messages["Show Whole Image"] },
              ]}
              onChange={function updateFit(fit) {
                updateSettings({ fit });
              }}
            />
          </li>
          <ToolSliderRow
            label={messages.Zoom}
            min={1}
            max={3}
            step={0.05}
            value={settings.zoom}
            formatValue={formatZoom}
            onChange={function updateZoom(zoom) {
              updateSettings({ zoom });
            }}
          />
          {settings.fit === "contain" ? (
            <>
              <li className="flex flex-col gap-2 px-4 py-2.5">
                <IosSegmentedControl
                  label={messages.Fill}
                  value={settings.fill}
                  options={[
                    { value: "blur", label: messages["Blurred Photo"] },
                    { value: "color", label: messages.Color },
                  ]}
                  onChange={function updateFill(fill) {
                    updateSettings({ fill });
                  }}
                />
              </li>
              {settings.fill === "color" ? (
                <ToolColorRow
                  label={messages.Color}
                  value={settings.fillColor}
                  onChange={function updateFillColor(fillColor) {
                    updateSettings({ fillColor });
                  }}
                />
              ) : null}
            </>
          ) : null}
          <IosSwitchRow
            label={messages["Show Safe Areas"]}
            checked={showSafeAreas}
            onCheckedChange={setShowSafeAreas}
          />
        </IosListSection>
        <IosListSection
          className="px-0"
          header={formatMessage(messages["{count} selected"], { count: selectedSizes.length })}
          footer={messages["Everything runs on this device. Nothing is uploaded."]}
        >
          <li className="flex gap-2 px-4 py-2.5">
            <button
              type="button"
              className={iosChipButtonClassName}
              onClick={function selectAll() {
                setSelectedIds(
                  new Set(
                    socialSizes.map(function toId(size) {
                      return size.id;
                    }),
                  ),
                );
              }}
            >
              {messages["Select All"]}
            </button>
            <button
              type="button"
              className={iosChipButtonClassName}
              onClick={function selectNone() {
                setSelectedIds(new Set());
              }}
            >
              {messages["Select None"]}
            </button>
          </li>
          {socialSizes.map(function renderSize(size) {
            const name = `${size.platform} ${messages[size.label]}`;
            const isPreviewed = size.id === previewId;
            return (
              <li key={size.id} className="flex items-center pr-4 pl-1">
                <ToolSelectionCheckbox
                  checked={selectedIds.has(size.id)}
                  label={formatMessage(messages["Include {name}"], { name })}
                  onToggle={function toggle() {
                    toggleSize(size.id);
                  }}
                />
                <button
                  type="button"
                  aria-pressed={isPreviewed}
                  className={cn(
                    "flex min-h-11 min-w-0 flex-1 items-center justify-between gap-3 rounded-ios-sm px-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/50",
                    isPreviewed ? "text-ios-tint" : "text-ios-label",
                  )}
                  onClick={function preview() {
                    setPreviewId(size.id);
                  }}
                >
                  <span className="truncate text-ios-body">{name}</span>
                  <span className="shrink-0 text-ios-subheadline text-ios-secondary-label tabular-nums">
                    {size.width} × {size.height}
                  </span>
                </button>
              </li>
            );
          })}
        </IosListSection>
      </div>
      <IosFloatingActionBar>
        <button
          type="button"
          disabled={isSaving || selectedSizes.length === 0}
          className={cn(iosFilledButtonClassName, "pointer-events-auto w-full max-w-md")}
          onClick={function startSave() {
            void saveImages();
          }}
        >
          <DownloadIcon aria-hidden="true" />
          {isSaving
            ? messages["Saving…"]
            : selectedSizes.length > 1
              ? formatMessage(messages["Download {count} Images"], { count: selectedSizes.length })
              : messages.Download}
        </button>
      </IosFloatingActionBar>
    </div>
  );
}
