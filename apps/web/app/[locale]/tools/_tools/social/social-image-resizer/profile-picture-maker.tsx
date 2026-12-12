"use client";
import type * as React from "react";

import { DownloadIcon } from "@workspace/icons/download-icon";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useRef, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ProfileSettings } from "./draw-resized-image";
import type { SocialImageResizerMessageKey } from "./social-image-resizer-messages";

import { iosFilledButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosFloatingActionBar } from "../../../../../../components/ios/ios-floating-action-bar";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolColorRow } from "../../../../../../components/tools/tool-color-row";
import { ToolPreviewSurface } from "../../../../../../components/tools/tool-preview-surface";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { canvasToBlob } from "../../../../../../lib/tools/images";
import { formatPercent } from "../shared/format-percent";
import { drawProfilePicture } from "./draw-resized-image";
import { FocusDragSurface } from "./focus-drag-surface";

interface ProfilePictureMakerProps {
  readonly baseName: string;
  readonly messages: ToolMessages<SocialImageResizerMessageKey>;
  readonly photo: ImageBitmap;
}

const outputSizes = ["400", "800", "1024"] as const;

type OutputSize = (typeof outputSizes)[number];

const previewSize = 640;

const defaultProfileSettings: ProfileSettings = {
  backgroundColor: "#ffffff",
  focusX: 0.5,
  focusY: 0.5,
  ringColor: "#0a84ff",
  ringWidth: 0,
  shape: "circle",
  transparent: true,
  zoom: 1,
};

function formatZoom(value: number) {
  return `${value.toFixed(2)}×`;
}

export function ProfilePictureMaker({
  baseName,
  messages,
  photo,
}: ProfilePictureMakerProps): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [settings, setSettings] = useState<ProfileSettings>(defaultProfileSettings);
  const [outputSize, setOutputSize] = useState<OutputSize>("800");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(
    function drawPreview(): (() => void) | undefined {
      const context = canvasRef.current?.getContext("2d");
      if (!context) return undefined;
      const frame = requestAnimationFrame(function paint() {
        drawProfilePicture(context, photo, previewSize, settings);
      });
      return function cancelPaint() {
        cancelAnimationFrame(frame);
      };
    },
    [photo, settings],
  );

  function updateSettings(changes: Partial<ProfileSettings>) {
    setSettings(function merge(current) {
      return { ...current, ...changes };
    });
  }

  async function savePicture() {
    setIsSaving(true);
    setError(null);
    try {
      const size = Number(outputSize);
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Canvas is unavailable.");
      drawProfilePicture(context, photo, size, settings);
      downloadBlob(await canvasToBlob(canvas, "image/png"), `${baseName}-profile-${size}.png`);
    } catch {
      setError(messages["Something went wrong. Try again."]);
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
      <div className="flex flex-col gap-3 lg:sticky lg:top-4">
        <ToolPreviewSurface className="flex items-center justify-center p-6">
          <div className="aspect-square w-full max-w-sm">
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
                width={previewSize}
                height={previewSize}

                aria-label={messages.Preview}
                className="block size-full"
              >
                {messages.Preview}
              </canvas>
            </FocusDragSurface>
          </div>
        </ToolPreviewSurface>
        <p className="px-4 text-ios-footnote text-ios-secondary-label">
          {messages["Drag the photo or use the arrow keys to choose what stays in view."]}
        </p>
        {error === null ? null : (
          <p role="alert" className="px-4 text-ios-footnote text-ios-red">
            {error}
          </p>
        )}
      </div>
      <div className="flex flex-col gap-6">
        <IosListSection className="px-0" header={messages["Profile Picture"]}>
          <li className="px-4 py-2.5">
            <IosSegmentedControl
              label={messages.Shape}
              value={settings.shape}
              options={[
                { value: "circle", label: messages.Circle },
                { value: "square", label: messages.Square },
              ]}
              onChange={function updateShape(shape) {
                updateSettings({ shape });
              }}
            />
          </li>
          <ToolSliderRow
            label={messages.Zoom}
            min={1}
            max={4}
            step={0.05}
            value={settings.zoom}
            formatValue={formatZoom}
            onChange={function updateZoom(zoom) {
              updateSettings({ zoom });
            }}
          />
        </IosListSection>
        <IosListSection className="px-0" header={messages.Ring}>
          <ToolSliderRow
            label={messages["Ring Width"]}
            min={0}
            max={0.12}
            step={0.005}
            value={settings.ringWidth}
            formatValue={formatPercent}
            onChange={function updateRingWidth(ringWidth) {
              updateSettings({ ringWidth });
            }}
          />
          <ToolColorRow
            label={messages["Ring Color"]}
            value={settings.ringColor}
            onChange={function updateRingColor(ringColor) {
              updateSettings({ ringColor });
            }}
          />
        </IosListSection>
        <IosListSection className="px-0" header={messages.Background}>
          <ToolColorRow
            label={messages.Background}
            value={settings.backgroundColor}
            onChange={function updateBackground(backgroundColor) {
              updateSettings({ backgroundColor });
            }}
          />
          <IosSwitchRow
            label={messages["Transparent Corners"]}
            checked={settings.transparent}
            onCheckedChange={function updateTransparent(transparent) {
              updateSettings({ transparent });
            }}
          />
        </IosListSection>
        <IosListSection
          className="px-0"
          header={messages.Size}
          footer={messages["Everything runs on this device. Nothing is uploaded."]}
        >
          <li className="px-4 py-2.5">
            <IosSegmentedControl
              label={messages.Size}
              value={outputSize}
              options={outputSizes.map(function toOption(value) {
                return { value, label: `${value} × ${value}` };
              })}
              onChange={setOutputSize}
            />
          </li>
        </IosListSection>
      </div>
      <IosFloatingActionBar>
        <button
          type="button"
          disabled={isSaving}
          className={cn(iosFilledButtonClassName, "pointer-events-auto w-full max-w-md")}
          onClick={function startSave() {
            void savePicture();
          }}
        >
          <DownloadIcon aria-hidden="true" />
          {isSaving
            ? messages["Saving…"]
            : `${messages.Download} · PNG ${outputSize} × ${outputSize}`}
        </button>
      </IosFloatingActionBar>
    </div>
  );
}
