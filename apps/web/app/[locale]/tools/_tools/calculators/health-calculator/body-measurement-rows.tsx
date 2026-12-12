"use client";
import type * as React from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { HealthCalculatorMessageKey } from "./health-calculator-messages";
import type { BodyMeasurements } from "./use-body-measurements";

import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";

interface BodyMeasurementRowsProps {
  readonly body: BodyMeasurements;
  readonly messages: ToolMessages<HealthCalculatorMessageKey>;
}

export function BodyMeasurementRows<Props extends BodyMeasurementRowsProps>({
  body,
  messages,
}: Readonly<Props>): React.JSX.Element {
  if (body.unitSystem === "metric") {
    return (
      <>
        <ToolNumberRow
          label={messages.Height}
          value={Math.round(body.heightCm * 10) / 10}
          min={0}
          unit="cm"
          onChange={body.setHeightCm}
        />
        <ToolNumberRow
          label={messages.Weight}
          value={Math.round(body.weightKg * 10) / 10}
          min={0}
          unit="kg"
          onChange={body.setWeightKg}
        />
      </>
    );
  }
  return (
    <>
      <ToolNumberRow
        label={`${messages.Height} (${messages.Feet})`}
        value={body.feet}
        min={0}
        step={1}
        unit="ft"
        onChange={function updateFeet(feet) {
          body.setFeetAndInches(feet, body.inches);
        }}
      />
      <ToolNumberRow
        label={`${messages.Height} (${messages.Inches})`}
        value={body.inches}
        min={0}
        unit="in"
        onChange={function updateInches(inches) {
          body.setFeetAndInches(body.feet, inches);
        }}
      />
      <ToolNumberRow
        label={messages.Weight}
        value={body.pounds}
        min={0}
        unit="lb"
        onChange={body.setPounds}
      />
    </>
  );
}
