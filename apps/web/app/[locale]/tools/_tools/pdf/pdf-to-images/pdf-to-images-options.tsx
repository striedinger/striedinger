"use client";
import type * as React from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { CanvasImageType } from "../../../../../../lib/tools/images";
import type { PdfToImagesMessageKey } from "./pdf-to-images-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";

export interface ImageExportSettings {
  readonly background: "white" | "transparent";
  readonly dpi: number;
  readonly quality: number;
  readonly type: CanvasImageType;
}

interface PdfToImagesOptionsProps {
  readonly messages: ToolMessages<PdfToImagesMessageKey>;
  readonly onChange: (changes: Partial<ImageExportSettings>) => void;
  readonly settings: ImageExportSettings;
}

function formatPercent(value: number) {
  return `${value}%`;
}

export function PdfToImagesOptions({
  messages,
  onChange,
  settings,
}: PdfToImagesOptionsProps): React.JSX.Element {
  return (
    <IosListSection className="px-0" header={messages.Options}>
      <ToolSliderRow
        label={messages.Resolution}
        min={72}
        max={600}
        step={6}
        value={settings.dpi}
        formatValue={function formatDpi(value) {
          return formatMessage(messages["{dpi} DPI"], { dpi: value });
        }}
        onChange={function changeDpi(dpi) {
          onChange({ dpi });
        }}
      />
      <ToolSelectRow
        label={messages.Format}
        value={settings.type}
        options={[
          { value: "image/png", label: "PNG" },
          { value: "image/jpeg", label: "JPEG" },
          { value: "image/webp", label: "WebP" },
        ]}
        onChange={function changeType(type) {
          onChange({ type });
        }}
      />
      {settings.type === "image/png" ? null : (
        <ToolSliderRow
          label={messages.Quality}
          min={40}
          max={100}
          value={settings.quality}
          formatValue={formatPercent}
          onChange={function changeQuality(quality) {
            onChange({ quality });
          }}
        />
      )}
      {settings.type === "image/jpeg" ? null : (
        <ToolSelectRow
          label={messages.Background}
          value={settings.background}
          options={[
            { value: "white", label: messages.White },
            { value: "transparent", label: messages.Transparent },
          ]}
          onChange={function changeBackground(background) {
            onChange({ background });
          }}
        />
      )}
    </IosListSection>
  );
}
