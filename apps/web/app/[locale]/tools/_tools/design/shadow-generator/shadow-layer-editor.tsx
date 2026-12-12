"use client";
import type * as React from "react";

import type { ShadowLayer } from "./shadow";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { ColorFieldRow } from "../shared/color-field-row";

export interface ShadowLayerEditorLabels {
  readonly blur: string;
  readonly color: string;
  readonly inset: string;
  readonly offsetX: string;
  readonly offsetY: string;
  readonly opacity: string;
  readonly spread: string;
}

interface ShadowLayerEditorProps {
  readonly heading: string;
  readonly labels: ShadowLayerEditorLabels;
  readonly layer: ShadowLayer;
  readonly onChange: (changes: Partial<ShadowLayer>) => void;
  readonly variant: "box" | "text";
}

function formatPixels(value: number) {
  return `${String(value)}px`;
}

function formatPercent(value: number) {
  return `${String(Math.round(value * 100))}%`;
}

export function ShadowLayerEditor({
  heading,
  labels,
  layer,
  onChange,
  variant,
}: ShadowLayerEditorProps): React.JSX.Element {
  return (
    <IosListSection className="px-0" header={heading}>
      <ToolSliderRow
        label={labels.offsetX}
        min={-100}
        max={100}
        value={layer.x}
        formatValue={formatPixels}
        onChange={function changeX(x) {
          onChange({ x });
        }}
      />
      <ToolSliderRow
        label={labels.offsetY}
        min={-100}
        max={100}
        value={layer.y}
        formatValue={formatPixels}
        onChange={function changeY(y) {
          onChange({ y });
        }}
      />
      <ToolSliderRow
        label={labels.blur}
        min={0}
        max={150}
        value={layer.blur}
        formatValue={formatPixels}
        onChange={function changeBlur(blur) {
          onChange({ blur });
        }}
      />
      {variant === "box" ? (
        <ToolSliderRow
          label={labels.spread}
          min={-50}
          max={50}
          value={layer.spread}
          formatValue={formatPixels}
          onChange={function changeSpread(spread) {
            onChange({ spread });
          }}
        />
      ) : null}
      <ColorFieldRow
        label={labels.color}
        value={layer.color}
        onChange={function changeColor(color) {
          onChange({ color: color.slice(0, 7) });
        }}
      />
      <ToolSliderRow
        label={labels.opacity}
        min={0}
        max={1}
        step={0.01}
        value={layer.opacity}
        formatValue={formatPercent}
        onChange={function changeOpacity(opacity) {
          onChange({ opacity });
        }}
      />
      {variant === "box" ? (
        <IosSwitchRow
          label={labels.inset}
          checked={layer.inset}
          onCheckedChange={function changeInset(inset) {
            onChange({ inset });
          }}
        />
      ) : null}
    </IosListSection>
  );
}
