"use client";
import type * as React from "react";

import { cn } from "@workspace/ui/lib/utils";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { QrGeneratorMessageKey } from "./qr-generator-messages";
import type { QrErrorCorrection, QrModuleShape, QrStyleSettings } from "./qr-render";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolColorRow } from "../../../../../../components/tools/tool-color-row";
import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { consumeResult } from "../../../../../../lib/consume-result";
import { canvasToBlob, loadImageBitmap } from "../../../../../../lib/tools/images";
import { hasText } from "../../../../../../lib/values";
import { maximumLogoScale } from "./qr-render";

interface QrStyleSectionProps {
  readonly messages: ToolMessages<QrGeneratorMessageKey>;
  readonly onChange: (style: QrStyleSettings) => void;
  readonly style: QrStyleSettings;
}

const logoPixelSize = 256;

async function readLogo(file: File) {
  const bitmap = await loadImageBitmap(file);
  try {
    const scale = Math.min(1, logoPixelSize / Math.max(bitmap.width, bitmap.height));
    const canvas = new OffscreenCanvas(
      Math.max(1, Math.round(bitmap.width * scale)),
      Math.max(1, Math.round(bitmap.height * scale)),
    );
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await canvasToBlob(canvas, "image/png");
    return await new Promise<string>(function readDataUrl(resolve, reject) {
      const reader = new FileReader();
      reader.addEventListener("load", function finishReading() {
        resolve(typeof reader.result === "string" ? reader.result : "");
      });
      reader.addEventListener("error", function failReading() {
        reject(reader.error ?? new Error("The logo could not be read."));
      });
      reader.readAsDataURL(blob);
    });
  } finally {
    bitmap.close();
  }
}

function formatPercent(value: number) {
  return `${Math.round(value * 100)}%`;
}

export function QrStyleSection({
  messages,
  onChange,
  style,
}: QrStyleSectionProps): React.JSX.Element {
  function update(change: Partial<QrStyleSettings>) {
    onChange({ ...style, ...change });
  }

  return (
    <IosListSection
      className="px-0"
      header={messages.Style}
      footer={
        hasText(style.logoHref)
          ? messages["A logo switches to high error correction so the code still scans."]
          : null
      }
    >
      <ToolSelectRow<QrErrorCorrection>
        label={messages["Error correction"]}
        value={hasText(style.logoHref) ? "H" : style.errorCorrection}
        options={[
          { value: "L", label: messages["Low (7%)"] },
          { value: "M", label: messages["Medium (15%)"] },
          { value: "Q", label: messages["Quartile (25%)"] },
          { value: "H", label: messages["High (30%)"] },
        ]}
        onChange={function updateErrorCorrection(errorCorrection) {
          update({ errorCorrection });
        }}
      />
      <ToolSelectRow<QrModuleShape>
        label={messages["Module shape"]}
        value={style.shape}
        options={[
          { value: "square", label: messages.Square },
          { value: "rounded", label: messages.Rounded },
          { value: "dots", label: messages.Dots },
        ]}
        onChange={function updateShape(shape) {
          update({ shape });
        }}
      />
      <ToolSliderRow
        label={messages["Quiet zone"]}
        min={0}
        max={8}
        value={style.quietZone}
        onChange={function updateQuietZone(quietZone) {
          update({ quietZone });
        }}
      />
      <ToolColorRow
        label={messages.Foreground}
        value={style.foreground}
        onChange={function updateForeground(foreground) {
          update({ foreground });
        }}
      />
      <ToolColorRow
        label={messages.Background}
        value={style.background}
        onChange={function updateBackground(background) {
          update({ background });
        }}
      />
      <li className="relative flex min-h-11 items-center justify-between gap-4 px-4 py-1.5 not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-4 not-last:after:h-px not-last:after:scale-y-50 not-last:after:bg-ios-separator">
        <span className="text-ios-body text-ios-label">{messages.Logo}</span>
        <span className="flex items-center gap-2">
          {hasText(style.logoHref) ? (
            <button
              type="button"
              className={cn(iosChipButtonClassName, "text-ios-red")}
              onClick={function removeLogo() {
                update({ logoHref: undefined });
              }}
            >
              {messages.Remove}
            </button>
          ) : null}
          <ToolFileButton
            accept="image/*"
            label={messages["Add Logo"]}
            onFiles={function addLogo([file]) {
              if (!file) return;
              void consumeResult(
                readLogo(file),
                function applyLogo(logoHref) {
                  update({ logoHref });
                },
                function ignoreUnreadableLogo() {},
              );
            }}
          />
        </span>
      </li>
      {hasText(style.logoHref) ? (
        <ToolSliderRow
          label={messages["Logo size"]}
          min={0.1}
          max={maximumLogoScale}
          step={0.01}
          value={style.logoScale}
          formatValue={formatPercent}
          onChange={function updateLogoScale(logoScale) {
            update({ logoScale });
          }}
        />
      ) : null}
    </IosListSection>
  );
}
