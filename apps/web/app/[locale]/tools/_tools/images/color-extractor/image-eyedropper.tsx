"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ColorExtractorMessageKey } from "./color-extractor-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolCopyValueRow } from "../../../../../../components/tools/tool-copy-value-row";
import { ToolPreviewSurface } from "../../../../../../components/tools/tool-preview-surface";
import {
  formatHexColor,
  formatHslColor,
  formatRgbColor,
  type RgbColor,
} from "../generators-shared/color-math";
import { fitWithin } from "../generators-shared/fit-size";

interface ImageEyedropperProps {
  readonly bitmap: ImageBitmap;
  readonly messages: ToolMessages<ColorExtractorMessageKey>;
}

const maxPreviewSize = 1600;

export function ImageEyedropper({ bitmap, messages }: ImageEyedropperProps): React.JSX.Element {
  const [picked, setPicked] = useState<RgbColor>();
  const size = fitWithin(bitmap.width, bitmap.height, maxPreviewSize, maxPreviewSize);

  function pickColor<CanvasType extends HTMLCanvasElement>(
    canvas: Readonly<CanvasType>,
    clientX: number,
    clientY: number,
    fromKeyboard: boolean,
  ) {
    const rect = canvas.getBoundingClientRect();
    const x = fromKeyboard ? canvas.width / 2 : ((clientX - rect.left) / rect.width) * canvas.width;
    const y = fromKeyboard
      ? canvas.height / 2
      : ((clientY - rect.top) / rect.height) * canvas.height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return;
    const pixel = context.getImageData(
      Math.min(canvas.width - 1, Math.max(0, Math.floor(x))),
      Math.min(canvas.height - 1, Math.max(0, Math.floor(y))),
      1,
      1,
    ).data;
    setPicked([pixel[0] ?? 0, pixel[1] ?? 0, pixel[2] ?? 0]);
  }

  return (
    <div className="flex flex-col gap-4">
      <ToolPreviewSurface className="p-0">
        <button
          type="button"
          aria-label={messages["Pick a color from the image"]}
          className="block cursor-crosshair outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/60"
          onClick={function pickFromImage<EventType extends React.MouseEvent<HTMLButtonElement>>(
            event: Readonly<EventType>,
          ) {
            const canvas = event.currentTarget.firstElementChild;
            if (canvas instanceof HTMLCanvasElement) {
              pickColor(canvas, event.clientX, event.clientY, event.detail === 0);
            }
          }}
        >
          <canvas
            width={size.width}
            height={size.height}
            className="block h-auto max-h-128 w-auto max-w-full"
            ref={function drawImage<CanvasType extends HTMLCanvasElement>(
              canvas: Readonly<CanvasType> | null,
            ) {
              canvas
                ?.getContext("2d", { willReadFrequently: true })
                ?.drawImage(bitmap, 0, 0, size.width, size.height);
            }}
          />
        </button>
      </ToolPreviewSurface>
      {picked ? (
        <IosListSection
          className="px-0"
          header={
            <span className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className="size-4 rounded-full ring-1 ring-ios-separator"
                style={{ backgroundColor: formatHexColor(picked) }}
              />
              {messages["Picked Color"]}
            </span>
          }
        >
          <ToolCopyValueRow
            label="HEX"
            value={formatHexColor(picked)}
            monospace
            copyLabel={messages.Copy}
            copiedLabel={messages.Copied}
          />
          <ToolCopyValueRow
            label="RGB"
            value={formatRgbColor(picked)}
            monospace
            copyLabel={messages.Copy}
            copiedLabel={messages.Copied}
          />
          <ToolCopyValueRow
            label="HSL"
            value={formatHslColor(picked)}
            monospace
            copyLabel={messages.Copy}
            copiedLabel={messages.Copied}
          />
        </IosListSection>
      ) : (
        <Text className="px-5 text-center text-ios-footnote text-ios-secondary-label">
          {messages["Tap the image to pick a color."]}
        </Text>
      )}
    </div>
  );
}
