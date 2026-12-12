"use client";
import type * as React from "react";
import type { ReactNode } from "react";

import type { CanvasImageType } from "../../../../../../lib/tools/images";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { formatPercent } from "./format-values";
import { exportFormatOptions, type ImageExportSettings } from "./image-export";

interface ImageExportSectionProps {
  readonly children?: ReactNode;
  readonly footer?: ReactNode;
  readonly formats?: readonly CanvasImageType[];
  readonly header: string;
  readonly labels: { readonly format: string; readonly quality: string };
  readonly onChange: (settings: ImageExportSettings) => void;
  readonly settings: ImageExportSettings;
}

export function ImageExportSection<Props extends ImageExportSectionProps>({
  children,
  footer,
  formats,
  header,
  labels,
  onChange,
  settings,
}: Readonly<Props>): React.JSX.Element {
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
