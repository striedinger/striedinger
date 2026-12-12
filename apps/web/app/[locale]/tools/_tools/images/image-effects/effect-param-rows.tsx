"use client";
import type * as React from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type {
  EffectParamSpec,
  EffectValues,
  ImageEffectId,
} from "../editing-kit/image-effect-catalog";
import type { ImageEffectsMessageKey } from "./image-effects-messages";

import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolColorRow } from "../../../../../../components/tools/tool-color-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { effectParamLabelKeys } from "../editing-kit/effect-labels";
import { getEffectParams } from "../editing-kit/image-effect-catalog";

interface EffectParamRowsProps {
  readonly effect: ImageEffectId;
  readonly messages: ToolMessages<ImageEffectsMessageKey>;
  readonly onChange: (values: EffectValues) => void;
  readonly values: EffectValues;
}

function formatParamValue(
  spec: Extract<EffectParamSpec, { readonly kind: "range" }>,
  value: number,
) {
  const rounded = Number.isInteger(spec.step) ? String(value) : value.toFixed(2);
  return spec.unit
    ? `${rounded}${spec.unit === "°" || spec.unit === "%" ? "" : " "}${spec.unit}`
    : rounded;
}

export function EffectParamRows({ effect, messages, onChange, values }: EffectParamRowsProps) {
  return getEffectParams(effect).map(function renderParam(spec): React.JSX.Element {
    const label = messages[effectParamLabelKeys[spec.id]];
    const value = values[spec.id] ?? spec.defaultValue;
    if (spec.kind === "toggle") {
      return (
        <IosSwitchRow
          key={spec.id}
          label={label}
          checked={value === true}
          onCheckedChange={function changeToggle(checked) {
            onChange({ ...values, [spec.id]: checked });
          }}
        />
      );
    }
    if (spec.kind === "color") {
      return (
        <ToolColorRow
          key={spec.id}
          label={label}
          value={typeof value === "string" ? value : spec.defaultValue}
          onChange={function changeColor(color) {
            onChange({ ...values, [spec.id]: color });
          }}
        />
      );
    }
    return (
      <ToolSliderRow
        key={spec.id}
        label={label}
        min={spec.min}
        max={spec.max}
        step={spec.step}
        value={typeof value === "number" ? value : spec.defaultValue}
        formatValue={function formatValue(current) {
          return formatParamValue(spec, current);
        }}
        onChange={function changeRange(next) {
          onChange({ ...values, [spec.id]: next });
        }}
      />
    );
  });
}
