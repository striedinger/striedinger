"use client";
import type * as React from "react";

import { DownloadIcon } from "@workspace/icons/download-icon";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useRef, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { CanvasImageType } from "../../../../../../lib/tools/images";
import type { SocialDesign, TemplateId } from "./social-design";
import type { SocialImageMakerMessageKey } from "./social-image-maker-messages";

import {
  iosChipButtonClassName,
  iosFilledButtonClassName,
} from "../../../../../../components/ios/ios-button-styles";
import { IosFloatingActionBar } from "../../../../../../components/ios/ios-floating-action-bar";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolPreviewSurface } from "../../../../../../components/tools/tool-preview-surface";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { canvasToBlob, loadImageBitmap } from "../../../../../../lib/tools/images";
import { formatPercent } from "../shared/format-percent";
import { SafeZoneOverlay } from "../shared/safe-zone-overlay";
import { findSocialSize, socialSizes } from "../shared/social-sizes";
import { useCloseReplacedBitmap } from "../shared/use-close-replaced-bitmap";
import { drawSocialImage } from "./draw-social-image";
import { MakerBackgroundSection } from "./maker-background-section";
import { MakerLogoSection } from "./maker-logo-section";
import { MakerTextSection } from "./maker-text-section";
import { defaultDesign, templateIds, templates } from "./social-design";

interface SocialImageMakerProps {
  readonly messages: ToolMessages<SocialImageMakerMessageKey>;
}

const templateLabelKeys = {
  bold: "Bold",
  minimal: "Minimal",
  editorial: "Editorial",
  neon: "Neon",
  announcement: "Announcement",
  quote: "Quote",
} as const satisfies Record<TemplateId, SocialImageMakerMessageKey>;

type ExportType = Extract<CanvasImageType, "image/png" | "image/jpeg">;

function useClosingBitmap() {
  const [bitmap, setBitmap] = useState<ImageBitmap | null>(null);
  useCloseReplacedBitmap(bitmap);
  return [bitmap, setBitmap] as const;
}

export function SocialImageMaker({ messages }: SocialImageMakerProps): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [sizeId, setSizeId] = useState("instagram-square");
  const [design, setDesign] = useState<SocialDesign>(defaultDesign);
  const [showSafeAreas, setShowSafeAreas] = useState(true);
  const [background, setBackground] = useClosingBitmap();
  const [logo, setLogo] = useClosingBitmap();
  const [exportType, setExportType] = useState<ExportType>("image/png");
  const [quality, setQuality] = useState(0.92);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const size = findSocialSize(sizeId);

  useEffect(
    function drawPreview(): (() => void) | undefined {
      const context = canvasRef.current?.getContext("2d");
      if (!context) return undefined;
      const frame = requestAnimationFrame(function paint() {
        drawSocialImage(context, size, design, { background, logo });
      });
      return function cancelPaint() {
        cancelAnimationFrame(frame);
      };
    },
    [size, design, background, logo],
  );

  function updateDesign(changes: Partial<SocialDesign>) {
    setDesign(function merge(current) {
      return { ...current, ...changes };
    });
  }

  async function readImage(file: File, apply: (bitmap: ImageBitmap) => void) {
    setError(null);
    try {
      apply(await loadImageBitmap(file));
    } catch {
      setError(messages["This file could not be read."]);
    }
  }

  async function saveImage() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setIsSaving(true);
    try {
      const blob = await canvasToBlob(
        canvas,
        exportType,
        exportType === "image/jpeg" ? quality : undefined,
      );
      downloadBlob(blob, `${size.id}.${exportType === "image/png" ? "png" : "jpg"}`);
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="grid gap-6 pb-24 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-start">
      <div className="flex flex-col gap-4 lg:sticky lg:top-4">
        <ToolPreviewSurface className="flex items-center justify-center p-4">
          <div
            className="relative w-full overflow-hidden rounded-ios-sm shadow-ios-raised"
            style={{
              aspectRatio: `${size.width} / ${size.height}`,
              maxWidth: `min(100%, calc(60vh * ${size.width / size.height}))`,
            }}
          >
            <canvas
              ref={canvasRef}
              width={size.width}
              height={size.height}

              aria-label={messages.Preview}
              className="block size-full"
            >
              {messages.Preview}
            </canvas>
            {showSafeAreas && size.zones.length > 0 ? (
              <SafeZoneOverlay
                width={size.width}
                height={size.height}
                zones={size.zones}
                labels={messages}
              />
            ) : null}
          </div>
        </ToolPreviewSurface>
        {showSafeAreas && size.zones.length > 0 ? (
          <p className="px-4 text-ios-footnote text-ios-secondary-label">
            {messages["Red areas are covered by the app; yellow outlines show what stays visible."]}
          </p>
        ) : null}
        {error === null ? null : (
          <p role="alert" className="px-4 text-ios-footnote text-ios-red">
            {error}
          </p>
        )}
      </div>
      <div className="flex flex-col gap-6">
        <IosListSection className="px-0" header={messages.Size}>
          <ToolSelectRow
            label={messages.Size}
            value={sizeId}
            options={socialSizes.map(function toOption(option) {
              return {
                value: option.id,
                label: formatMessage(messages["{platform} {label}, {width} × {height}"], {
                  platform: option.platform,
                  label: messages[option.label],
                  width: option.width,
                  height: option.height,
                }),
              };
            })}
            onChange={setSizeId}
          />
          <IosSwitchRow
            label={messages["Show Safe Areas"]}
            checked={showSafeAreas}
            onCheckedChange={setShowSafeAreas}
          />
        </IosListSection>
        <IosListSection className="px-0" header={messages.Templates}>
          <li className="flex flex-wrap gap-2 px-4 py-3">
            {templateIds.map(function renderTemplate(templateId) {
              return (
                <button
                  key={templateId}
                  type="button"
                  className={iosChipButtonClassName}
                  onClick={function applyTemplate() {
                    updateDesign(templates[templateId]);
                  }}
                >
                  {messages[templateLabelKeys[templateId]]}
                </button>
              );
            })}
          </li>
        </IosListSection>
        <MakerTextSection design={design} messages={messages} onChange={updateDesign} />
        <MakerBackgroundSection
          design={design}
          hasImage={background !== null}
          messages={messages}
          onChange={updateDesign}
          onImage={function chooseBackground(file) {
            void readImage(file, setBackground);
          }}
        />
        <MakerLogoSection
          design={design}
          hasLogo={logo !== null}
          messages={messages}
          onChange={updateDesign}
          onLogo={function chooseLogo(file) {
            if (file) void readImage(file, setLogo);
            else setLogo(null);
          }}
        />
        <IosListSection
          className="px-0"
          header={messages.Format}
          footer={messages["Everything runs on this device. Nothing is uploaded."]}
        >
          <li className="px-4 py-2.5">
            <IosSegmentedControl
              label={messages.Format}
              value={exportType}
              options={[
                { value: "image/png", label: "PNG" },
                { value: "image/jpeg", label: "JPEG" },
              ]}
              onChange={setExportType}
            />
          </li>
          {exportType === "image/jpeg" ? (
            <ToolSliderRow
              label={messages.Quality}
              min={0.5}
              max={1}
              step={0.01}
              value={quality}
              formatValue={formatPercent}
              onChange={setQuality}
            />
          ) : null}
        </IosListSection>
      </div>
      <IosFloatingActionBar>
        <button
          type="button"
          disabled={isSaving}
          className={cn(iosFilledButtonClassName, "pointer-events-auto w-full max-w-md")}
          onClick={function startSave() {
            void saveImage();
          }}
        >
          <DownloadIcon aria-hidden="true" />
          {isSaving ? messages["Saving…"] : `${messages.Download} · ${size.width} × ${size.height}`}
        </button>
      </IosFloatingActionBar>
    </div>
  );
}
