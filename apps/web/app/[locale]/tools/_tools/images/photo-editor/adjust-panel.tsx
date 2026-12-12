"use client";
import type * as React from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ColorAdjustments } from "../editing-kit/pixel-ops";
import type { PhotoLook } from "./photo-edit-state";
import type { PhotoEditorMessageKey } from "./photo-editor-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { neutralColorAdjustments } from "../editing-kit/pixel-ops";

interface AdjustPanelProps {
  readonly look: PhotoLook;
  readonly messages: ToolMessages<PhotoEditorMessageKey>;
  readonly onChange: (look: PhotoLook) => void;
}

const lightAdjustments = [
  ["exposure", "Exposure"],
  ["brightness", "Brightness"],
  ["contrast", "Contrast"],
  ["highlights", "Highlights"],
  ["shadows", "Shadows"],
] as const satisfies readonly (readonly [keyof ColorAdjustments, PhotoEditorMessageKey])[];

const colorAdjustments = [
  ["saturation", "Saturation"],
  ["vibrance", "Vibrance"],
  ["warmth", "Warmth"],
  ["tint", "Tint"],
] as const satisfies readonly (readonly [keyof ColorAdjustments, PhotoEditorMessageKey])[];

function formatSigned(value: number) {
  return value > 0 ? `+${value}` : String(value);
}

export function AdjustPanel({ look, messages, onChange }: AdjustPanelProps): React.JSX.Element {
  function renderAdjustment([key, labelKey]: readonly [
    keyof ColorAdjustments,
    PhotoEditorMessageKey,
  ]) {
    return (
      <ToolSliderRow
        key={key}
        label={messages[labelKey]}
        min={-100}
        max={100}
        value={look.adjustments[key]}
        formatValue={formatSigned}
        onChange={function changeAdjustment(value) {
          onChange({ ...look, adjustments: { ...look.adjustments, [key]: value } });
        }}
      />
    );
  }

  return (
    <>
      <IosListSection className="px-0" header={messages.Light}>
        {lightAdjustments.map(function mapRenderAdjustment(entryValue) {
          return renderAdjustment(entryValue);
        })}
      </IosListSection>
      <IosListSection className="px-0" header={messages.Color}>
        {colorAdjustments.map(function mapRenderAdjustment(entryValue) {
          return renderAdjustment(entryValue);
        })}
      </IosListSection>
      <IosListSection className="px-0" header={messages.Detail}>
        <ToolSliderRow
          label={messages.Sharpness}
          min={0}
          max={100}
          value={look.sharpness}
          onChange={function changeSharpness(sharpness) {
            onChange({ ...look, sharpness });
          }}
        />
        <ToolSliderRow
          label={messages.Vignette}
          min={0}
          max={100}
          value={look.vignette}
          onChange={function changeVignette(vignette) {
            onChange({ ...look, vignette });
          }}
        />
        <li className="flex justify-end px-4 py-2">
          <button
            type="button"
            className={iosChipButtonClassName}
            onClick={function resetAdjustments() {
              onChange({
                ...look,
                adjustments: neutralColorAdjustments,
                sharpness: 0,
                vignette: 0,
              });
            }}
          >
            {messages["Reset Adjustments"]}
          </button>
        </li>
      </IosListSection>
    </>
  );
}
