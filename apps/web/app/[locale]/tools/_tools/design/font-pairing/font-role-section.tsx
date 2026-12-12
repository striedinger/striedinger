"use client";
import type * as React from "react";

import type { TextStyle } from "./font-pairing";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";

export interface FontRoleLabels {
  readonly font: string;
  readonly lineHeight: string;
  readonly load: string;
  readonly size: string;
  readonly weight: string;
}

interface FontRoleSectionProps {
  readonly fontOptions: readonly { readonly label: string; readonly value: string }[];
  readonly fontValue: string;
  readonly heading: string;
  readonly labels: FontRoleLabels;
  readonly maxSize: number;
  readonly minSize: number;
  readonly onFile: (file: File) => void;
  readonly onFontChange: (value: string) => void;
  readonly onStyleChange: (style: TextStyle) => void;
  readonly style: TextStyle;
}

function formatPixels(value: number) {
  return `${String(value)}px`;
}

function formatLineHeight(value: number) {
  return value.toFixed(2);
}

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
}: FontRoleSectionProps): React.JSX.Element {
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
