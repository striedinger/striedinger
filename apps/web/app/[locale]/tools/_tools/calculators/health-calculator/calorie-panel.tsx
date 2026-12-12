"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { HealthCalculatorMessageKey } from "./health-calculator-messages";
import type { BodyMeasurements } from "./use-body-measurements";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ownKeys } from "../../../../../../lib/values";
import { formatNumber } from "../shared/calculator-format";
import { CalculatorTable } from "../shared/calculator-table";
import { ResultHero } from "../shared/result-hero";
import { ResultRows } from "../shared/result-rows";
import { BodyMeasurementRows } from "./body-measurement-rows";
import {
  activityFactors,
  basalMetabolicRate,
  caloriesForGoal,
  macroGrams,
  macroSplits,
  poundKilograms,
  type ActivityLevel,
  type MacroSplit,
  type Sex,
} from "./health";

interface CaloriePanelProps {
  readonly body: BodyMeasurements;
  readonly locale: string;
  readonly messages: ToolMessages<HealthCalculatorMessageKey>;
}

const activityLabelKeys = {
  sedentary: "Sedentary: little or no exercise",
  light: "Light: exercise 1–3 days a week",
  moderate: "Moderate: exercise 3–5 days a week",
  active: "Active: exercise 6–7 days a week",
  "very-active": "Very active: hard exercise or a physical job",
} as const satisfies Record<ActivityLevel, HealthCalculatorMessageKey>;

const splitLabelKeys = {
  balanced: "Balanced",
  "low-carb": "Low carb",
  "high-protein": "High protein",
  "low-fat": "Low fat",
} as const satisfies Record<MacroSplit, HealthCalculatorMessageKey>;

const metricRates = [0.25, 0.5, 1] as const;
const imperialRates = [0.5, 1, 2] as const;

export function CaloriePanel<Props extends CaloriePanelProps>({
  body,
  locale,
  messages,
}: Readonly<Props>): React.JSX.Element {
  const [sex, setSex] = useState<Sex>("female");
  const [age, setAge] = useState(30);
  const [activity, setActivity] = useState<ActivityLevel>("moderate");
  const [goalIndex, setGoalIndex] = useState("0");
  const [split, setSplit] = useState<MacroSplit>("balanced");
  const isImperial = body.unitSystem === "imperial";
  const bmr = basalMetabolicRate(sex, body.weightKg, body.heightCm, age);
  const maintenance = bmr * activityFactors[activity];
  const rates = isImperial ? imperialRates : metricRates;
  const unit = isImperial ? "lb" : "kg";

  function rateLabel(rate: number) {
    return `${formatNumber(locale, rate, 2)} ${unit}`;
  }

  const goals = [
    { label: messages["Maintain weight"], kilogramsPerWeek: 0 },
    ...rates.map(function loseGoal(rate) {
      return {
        label: formatMessage(messages["Lose {amount} per week"], { amount: rateLabel(rate) }),
        kilogramsPerWeek: -(isImperial ? rate * poundKilograms : rate),
      };
    }),
    ...rates.slice(0, 2).map(function gainGoal(rate) {
      return {
        label: formatMessage(messages["Gain {amount} per week"], { amount: rateLabel(rate) }),
        kilogramsPerWeek: isImperial ? rate * poundKilograms : rate,
      };
    }),
  ];
  const selectedGoal = goals[Number(goalIndex)] ?? goals[0];
  const goalCalories = caloriesForGoal(maintenance, selectedGoal?.kilogramsPerWeek ?? 0);
  const macros = macroGrams(goalCalories, split);
  const minimumCalories = sex === "male" ? 1500 : 1200;
  const isValid = Number.isFinite(bmr) && bmr > 0;

  function kcal(value: number) {
    return `${formatNumber(locale, value, 0)} kcal`;
  }

  function grams(value: number) {
    return `${formatNumber(locale, value, 0)} g`;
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
            "Estimates use the Mifflin–St Jeor equation and about 7,700 kcal per kilogram of body fat."
          ]
        }
      >
        <ToolSelectRow
          label={messages.Sex}
          value={sex}
          options={[
            { value: "female", label: messages.Female },
            { value: "male", label: messages.Male },
          ]}
          onChange={setSex}
        />
        <ToolNumberRow
          label={messages.Age}
          value={age}
          min={15}
          max={100}
          step={1}
          onChange={setAge}
        />
        <BodyMeasurementRows body={body} messages={messages} />
        <ToolSelectRow
          label={messages.Activity}
          value={activity}
          options={ownKeys(activityLabelKeys).map(function createOption(value) {
            return { value, label: messages[activityLabelKeys[value]] };
          })}
          onChange={setActivity}
        />
      </IosListSection>
      {isValid ? (
        <>
          <ResultHero
            label={messages["Maintenance calories"]}
            value={kcal(maintenance)}
            detail={`${messages["Basal metabolic rate"]}: ${kcal(bmr)} × ${activityFactors[activity]}`}
          />
          <CalculatorTable
            heading={messages.Goal}
            columns={[messages.Goal, messages["Calories per day"]]}
            rows={goals.map(function describeGoal(goal: {
              readonly label: string;
              readonly kilogramsPerWeek: number;
            }) {
              return [goal.label, kcal(caloriesForGoal(maintenance, goal.kilogramsPerWeek))];
            })}
            footer={
              goalCalories < minimumCalories
                ? formatMessage(
                    messages[
                      "Eating fewer than {count} kcal a day isn't recommended without medical supervision."
                    ],
                    { count: formatNumber(locale, minimumCalories, 0) },
                  )
                : undefined
            }
          />
          <IosListSection className="px-0" header={messages.Macronutrients}>
            <ToolSelectRow
              label={messages.Goal}
              value={goalIndex}
              options={goals.map(function createGoalOption(
                goal: { readonly label: string; readonly kilogramsPerWeek: number },
                index,
              ) {
                return { value: String(index), label: goal.label };
              })}
              onChange={setGoalIndex}
            />
            <ToolSelectRow
              label={messages.Split}
              value={split}
              options={ownKeys(macroSplits).map(function createSplitOption(value) {
                const shares = macroSplits[value];
                return {
                  value,
                  label: `${messages[splitLabelKeys[value]]} (${shares.protein}/${shares.carbs}/${shares.fat})`,
                };
              })}
              onChange={setSplit}
            />
          </IosListSection>
          <ResultRows
            copyLabel={messages.Copy}
            copiedLabel={messages.Copied}
            rows={[
              [messages["Calories per day"], kcal(goalCalories)],
              [messages.Protein, grams(macros.protein)],
              [messages.Carbohydrates, grams(macros.carbs)],
              [messages.Fat, grams(macros.fat)],
            ]}
          />
        </>
      ) : null}
    </>
  );
}
