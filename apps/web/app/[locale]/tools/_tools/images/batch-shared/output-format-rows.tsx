"use client";

import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { exportFormatLabels, type BatchOutputFormat } from "./output-format";

interface OutputFormatRowsLabels {
  format: string;
  keep?: string;
  quality: string;
}

interface OutputFormatRowsProps<Format extends BatchOutputFormat> {
  /** Formats offered; batch tools add `keep` to preserve each file's own format. */
  formats: readonly Format[];
  labels: OutputFormatRowsLabels;
  onFormatChange: (format: Format) => void;
  onQualityChange: (quality: number) => void;
  /** From 1 to 100; shown only when the chosen format is lossy. */
  quality: number;
  value: Format;
}

function formatPercent(value: number) {
  return `${value}%`;
}

/** List rows that pick the export format and, for JPEG and WebP, the encoding quality. */
export function OutputFormatRows<Format extends BatchOutputFormat>({
  formats,
  labels,
  onFormatChange,
  onQualityChange,
  quality,
  value,
}: OutputFormatRowsProps<Format>) {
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
