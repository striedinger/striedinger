"use client";
import type * as React from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { HealthCalculatorMessageKey } from "./health-calculator-messages";
import type { BodyMeasurements } from "./use-body-measurements";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { formatNumber } from "../shared/calculator-format";
import { ResultHero } from "../shared/result-hero";
import { ResultRows } from "../shared/result-rows";
import { BodyMeasurementRows } from "./body-measurement-rows";
import {
  bmiCategory,
  bodyMassIndex,
  healthyWeightRange,
  poundKilograms,
  type BmiCategory,
} from "./health";

interface BmiPanelProps {
  readonly body: BodyMeasurements;
  readonly locale: string;
  readonly messages: ToolMessages<HealthCalculatorMessageKey>;
}

const categoryLabelKeys = {
  underweight: "Underweight",
  healthy: "Healthy weight",
  overweight: "Overweight",
  "obesity-1": "Obesity class I",
  "obesity-2": "Obesity class II",
  "obesity-3": "Obesity class III",
} as const satisfies Record<BmiCategory, HealthCalculatorMessageKey>;

export function BmiPanel<Props extends BmiPanelProps>({
  body,
  locale,
  messages,
}: Readonly<Props>): React.JSX.Element {
  const bmi = bodyMassIndex(body.weightKg, body.heightCm);
  const range = healthyWeightRange(body.heightCm);
  const isImperial = body.unitSystem === "imperial";

  function weight(kilograms: number) {
    return isImperial
      ? `${formatNumber(locale, kilograms / poundKilograms, 1)} lb`
      : `${formatNumber(locale, kilograms, 1)} kg`;
  }

  return (
    <>
      <IosSegmentedControl
        label={messages.Units}
        value={body.unitSystem}
        options={[
          { value: "metric", label: messages.Metric },
          { value: "imperial", label: messages.Imperial },
        ]}
        onChange={body.setUnitSystem}
      />
      <IosListSection
        className="px-0"
        footer={
          messages[
            "BMI doesn't tell muscle from fat and doesn't apply to children or during pregnancy. Use it for screening, not diagnosis."
          ]
        }
      >
        <BodyMeasurementRows body={body} messages={messages} />
      </IosListSection>
      <ResultHero
        label={messages["Body mass index"]}
        value={formatNumber(locale, bmi, 1)}
        detail={
          Number.isFinite(bmi)
            ? `${messages[categoryLabelKeys[bmiCategory(bmi)]]} · BMI = kg ÷ m²`
            : undefined
        }
      />
      {Number.isFinite(bmi) ? (
        <ResultRows
          copyLabel={messages.Copy}
          copiedLabel={messages.Copied}
          rows={[
            [messages.Category, messages[categoryLabelKeys[bmiCategory(bmi)]]],
            [
              messages["Healthy weight for your height"],
              `${weight(range.minimum)} – ${weight(range.maximum)}`,
            ],
            [messages["BMI Prime"], formatNumber(locale, bmi / 25, 2)],
          ]}
        />
      ) : null}
    </>
  );
}
