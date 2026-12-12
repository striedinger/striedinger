"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { QrGeneratorMessageKey } from "./qr-generator-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolCopyValueRow } from "../../../../../../components/tools/tool-copy-value-row";
import { ToolPreviewSurface } from "../../../../../../components/tools/tool-preview-surface";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import { hasText, ownKeys } from "../../../../../../lib/values";
import { isScannableColorPair } from "../shared/color-contrast";
import { ImageExportActions } from "../shared/image-export-actions";
import { SvgPreview } from "../shared/svg-preview";
import { buildQrPayload, initialQrFields, type QrContentType } from "./qr-content";
import { QrContentFields } from "./qr-content-fields";
import { createQrMatrix, renderQrSvg, type QrStyleSettings } from "./qr-render";
import { QrStyleSection } from "./qr-style-section";

interface QrGeneratorProps {
  readonly messages: ToolMessages<QrGeneratorMessageKey>;
}

const contentLabelKeys = {
  url: "Link",
  text: "Text",
  wifi: "Wi-Fi",
  contact: "Contact",
  email: "Email",
  sms: "SMS",
  phone: "Phone",
  geo: "Location",
  event: "Event",
} as const satisfies Record<QrContentType, QrGeneratorMessageKey>;

export function QrGenerator({ messages }: QrGeneratorProps): React.JSX.Element {
  const [type, setType] = useState<QrContentType>("url");
  const [fields, setFields] = useState(initialQrFields);
  const [style, setStyle] = useState<QrStyleSettings>({
    background: "#ffffff",
    foreground: "#000000",
    errorCorrection: "M",
    quietZone: 4,
    shape: "square",
    logoHref: undefined,
    logoScale: 0.2,
  });
  const [pngSize, setPngSize] = useState(1_024);
  const debouncedFields = useDebouncedValue(fields, 150);
  const payloadResult = buildQrPayload(type, debouncedFields);
  const errorCorrection = hasText(style.logoHref) ? "H" : style.errorCorrection;
  const matrix =
    payloadResult.status === "ready"
      ? createQrMatrix(payloadResult.payload, errorCorrection, style.quietZone)
      : undefined;
  const svg = matrix
    ? renderQrSvg(matrix, {
        foreground: style.foreground,
        background: style.background,
        shape: style.shape,
        logoHref: style.logoHref,
        logoScale: style.logoScale,
      })
    : undefined;

  let status: string | undefined;
  if (payloadResult.status === "empty") status = messages["Enter content to create a QR code."];
  else if (payloadResult.status === "invalidLocation") {
    status = messages["Coordinates must be within ±90° latitude and ±180° longitude."];
  } else if (!matrix) {
    status =
      messages["This is too much content for a QR code. Shorten it or lower the error correction."];
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2 lg:items-start lg:gap-5">
      <div className="flex min-w-0 flex-col gap-6">
        <IosListSection className="px-0" header={messages.Content}>
          <ToolSelectRow
            label={messages.Type}
            value={type}
            options={ownKeys(contentLabelKeys).map(function createOption(value) {
              return { value, label: messages[contentLabelKeys[value]] };
            })}
            onChange={setType}
          />
        </IosListSection>
        <QrContentFields type={type} fields={fields} messages={messages} onChange={setFields} />
        <QrStyleSection messages={messages} style={style} onChange={setStyle} />
      </div>
      <div className="flex min-w-0 flex-col gap-6 lg:sticky lg:top-4">
        <ToolPreviewSurface className="aspect-square p-6">
          {hasText(svg) ? (
            <SvgPreview svg={svg} label={messages["QR code"]} className="size-full" />
          ) : (
            <Text
              aria-live="polite"
              aria-atomic="true"
              className="max-w-xs text-center text-ios-subheadline text-ios-secondary-label"
            >
              {status}
            </Text>
          )}
        </ToolPreviewSurface>
        {hasText(svg) && !isScannableColorPair(style.foreground, style.background) ? (
          <Text role="alert" className="px-5 text-ios-footnote text-ios-orange">
            {messages["Low contrast or light marks on a dark background may not scan."]}
          </Text>
        ) : null}
        {hasText(svg) && matrix ? (
          <>
            <IosListSection className="px-0" header={messages.Export}>
              <ToolSliderRow
                label={messages.Size}
                min={128}
                max={4_096}
                step={64}
                value={pngSize}
                formatValue={formatPixels}
                onChange={setPngSize}
              />
              {payloadResult.status === "ready" ? (
                <ToolCopyValueRow
                  label={messages["Encoded text"]}
                  value={payloadResult.payload}
                  monospace
                  copyLabel={messages.Copy}
                  copiedLabel={messages.Copied}
                />
              ) : null}
            </IosListSection>
            <ImageExportActions
              svg={svg}
              fileBaseName="qr-code"
              pngWidth={pngSize}
              pngHeight={pngSize}
              labels={{
                downloadPng: messages["Download PNG"],
                downloadSvg: messages["Download SVG"],
                copyImage: messages["Copy Image"],
                imageCopied: messages["Image Copied"],
                cannotCopy: messages["This browser can’t copy images."],
              }}
            />
          </>
        ) : null}
      </div>
    </div>
  );
}

function formatPixels(value: number) {
  return `${value} px`;
}
