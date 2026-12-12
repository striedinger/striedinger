"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { HealthCalculatorMessageKey } from "./health-calculator-messages";

import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { BmiPanel } from "./bmi-panel";
import { CaloriePanel } from "./calorie-panel";
import { PacePanel } from "./pace-panel";
import { useBodyMeasurements } from "./use-body-measurements";

interface HealthCalculatorProps {
  readonly locale: string;
  readonly messages: ToolMessages<HealthCalculatorMessageKey>;
}

type HealthMode = "bmi" | "calories" | "pace";

export function HealthCalculator({ locale, messages }: HealthCalculatorProps): React.JSX.Element {
  const [mode, setMode] = useState<HealthMode>("bmi");
  const body = useBodyMeasurements(locale === "en" ? "imperial" : "metric");

  return (
    <>
      <IosSegmentedControl
        label={messages.Calculator}
        value={mode}
        options={[
          { value: "bmi", label: messages.BMI },
          { value: "calories", label: messages.Calories },
          { value: "pace", label: messages.Pace },
        ]}
        onChange={setMode}
      />
      {mode === "bmi" ? <BmiPanel locale={locale} messages={messages} body={body} /> : null}
      {mode === "calories" ? (
        <CaloriePanel locale={locale} messages={messages} body={body} />
      ) : null}
      {mode === "pace" ? <PacePanel locale={locale} messages={messages} /> : null}
    </>
  );
}
