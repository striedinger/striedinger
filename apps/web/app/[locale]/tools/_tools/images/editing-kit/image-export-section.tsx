"use client";

import type { ReactNode } from "react";

import type { CanvasImageType } from "../../../../../../lib/tools/images";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { formatPercent } from "./format-values";
import { exportFormatOptions, type ImageExportSettings } from "./image-export";

interface ImageExportSectionProps {
  /** Extra rows, such as a file name suffix. */
  children?: ReactNode;
  footer?: ReactNode;
  /** Limits the formats, such as PNG and WebP for images that keep transparency. */
  formats?: readonly CanvasImageType[];
  header: string;
  labels: { format: string; quality: string };
  onChange: (settings: ImageExportSettings) => void;
  settings: ImageExportSettings;
}

/** The output format and quality rows every image editing tool shares. */
export function ImageExportSection({
  children,
  footer,
  formats,
  header,
  labels,
  onChange,
  settings,
}: ImageExportSectionProps) {
  const options = exportFormatOptions.filter(function isOffered(option) {
    return !formats || formats.includes(option.value);
  });

  return (
    <IosListSection className="px-0" header={header} footer={footer}>
      <ToolSelectRow
        label={labels.format}
        value={settings.format}
        options={options}
        onChange={function changeFormat(format) {
          onChange({ ...settings, format });
        }}
      />
      {settings.format === "image/png" ? null : (
        <ToolSliderRow
          label={labels.quality}
          min={40}
          max={100}
          value={settings.quality}
          formatValue={formatPercent}
          onChange={function changeQuality(quality) {
            onChange({ ...settings, quality });
          }}
        />
      )}
      {children}
    </IosListSection>
  );
}
