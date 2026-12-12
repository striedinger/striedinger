"use client";
import type * as React from "react";

import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { exportFormatLabels, type BatchOutputFormat } from "./output-format";

interface OutputFormatRowsLabels {
  readonly format: string;
  readonly keep?: string;
  readonly quality: string;
}

interface OutputFormatRowsProps<Format extends BatchOutputFormat> {
  readonly formats: readonly Format[];
  readonly labels: OutputFormatRowsLabels;
  readonly onFormatChange: (format: Format) => void;
  readonly onQualityChange: (quality: number) => void;
  readonly quality: number;
  readonly value: Format;
}

function formatPercent(value: number) {
  return `${value}%`;
}

export function OutputFormatRows<Format extends BatchOutputFormat>({
  formats,
  labels,
  onFormatChange,
  onQualityChange,
  quality,
  value,
}: OutputFormatRowsProps<Format>): React.JSX.Element {
  return (
    <>
      <ToolSelectRow
        label={labels.format}
        value={value}
        options={formats.map(function createOption(format) {
          const choice: BatchOutputFormat = format;
          return {
            value: format,
            label: choice === "keep" ? (labels.keep ?? choice) : exportFormatLabels[choice],
          };
        })}
        onChange={onFormatChange}
      />
      {value === "png" ? null : (
        <ToolSliderRow
          label={labels.quality}
          min={1}
          max={100}
          value={quality}
          formatValue={formatPercent}
          onChange={onQualityChange}
        />
      )}
    </>
  );
}
