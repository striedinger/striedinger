"use client";

import type { TextStyle } from "./font-pairing";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";

export interface FontRoleLabels {
  font: string;
  lineHeight: string;
  load: string;
  size: string;
  weight: string;
}

interface FontRoleSectionProps {
  fontOptions: readonly { label: string; value: string }[];
  fontValue: string;
  heading: string;
  labels: FontRoleLabels;
  maxSize: number;
  minSize: number;
  onFile: (file: File) => void;
  onFontChange: (value: string) => void;
  onStyleChange: (style: TextStyle) => void;
  style: TextStyle;
}

function formatPixels(value: number) {
  return `${String(value)}px`;
}

function formatLineHeight(value: number) {
  return value.toFixed(2);
}

/** Font, size, weight, and line height for headings or body text, with a font file loader. */
export function FontRoleSection({
  fontOptions,
  fontValue,
  heading,
  labels,
  maxSize,
  minSize,
  onFile,
  onFontChange,
  onStyleChange,
  style,
}: FontRoleSectionProps) {
  return (
    <IosListSection
      className="px-0"
      header={heading}
      footer={
        <span className="flex pt-1">
          <ToolFileButton
            accept=".ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2"
            label={labels.load}
            onFiles={function loadFirst(files) {
              const [file] = files;
              if (file) onFile(file);
            }}
          />
        </span>
      }
    >
      <ToolSelectRow
        label={labels.font}
        value={fontValue}
        options={fontOptions}
        onChange={onFontChange}
      />
      <ToolSliderRow
        label={labels.size}
        min={minSize}
        max={maxSize}
        value={style.size}
        formatValue={formatPixels}
        onChange={function changeSize(size) {
          onStyleChange({ ...style, size });
        }}
      />
      <ToolSliderRow
        label={labels.weight}
        min={100}
        max={900}
        step={100}
        value={style.weight}
        onChange={function changeWeight(weight) {
          onStyleChange({ ...style, weight });
        }}
      />
      <ToolSliderRow
        label={labels.lineHeight}
        min={0.8}
        max={2.2}
        step={0.05}
        value={style.lineHeight}
        formatValue={formatLineHeight}
        onChange={function changeLineHeight(lineHeight) {
          onStyleChange({ ...style, lineHeight });
        }}
      />
    </IosListSection>
  );
}
