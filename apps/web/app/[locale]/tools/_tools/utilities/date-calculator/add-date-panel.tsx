"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { DateCalculatorMessageKey } from "./date-calculator-messages";
import type { Workweek } from "./workweek-section";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { ownKeys } from "../../../../../../lib/values";
import { useTodayIso } from "../shared/use-today";
import { formatFullDate } from "./date-formatting";
import { addToDate, formatIsoDate, parseIsoDate, toDayNumber, type DateUnit } from "./date-math";
import { WorkweekSection } from "./workweek-section";

interface AddDatePanelProps {
  readonly locale: string;
  readonly messages: ToolMessages<DateCalculatorMessageKey>;
  readonly workweek: Workweek;
}

const unitLabelKeys = {
  days: "Days",
  weeks: "Weeks",
  months: "Months",
  years: "Years",
  businessDays: "Business days",
} as const satisfies Record<DateUnit, DateCalculatorMessageKey>;

const maximumAmount = 100_000;

export function AddDatePanel({ locale, messages, workweek }: AddDatePanelProps): React.JSX.Element {
  const todayIso = useTodayIso();
  const [dateText, setDateText] = useState<string | null>(null);
  const [operation, setOperation] = useState<"add" | "subtract">("add");
  const [amount, setAmount] = useState(30);
  const [unit, setUnit] = useState<DateUnit>("days");
  const dateValue = dateText ?? todayIso;
  const date = parseIsoDate(dateValue);
  const signedAmount = Number.isFinite(amount)
    ? Math.trunc(Math.min(Math.abs(amount), maximumAmount))
    : 0;
  const result = date
    ? addToDate(date, operation === "add" ? signedAmount : -signedAmount, unit, {
        weekendDays: workweek.weekendDays,
        holidays: workweek.holidays.dayNumbers,
      })
    : undefined;
  const reachableResult = result && result.year >= 1 && result.year <= 9_999 ? result : undefined;

  return (
    <>
      <IosListSection className="px-0">
        <ToolTextInputRow
          type="date"
          label={messages.Date}
          value={dateValue}
          onChange={setDateText}
        />
      </IosListSection>
      <IosSegmentedControl
        label={messages.Mode}
        value={operation}
        options={[
          { value: "add", label: messages.Add },
          { value: "subtract", label: messages.Subtract },
        ]}
        onChange={setOperation}
      />
      <IosListSection className="px-0">
        <ToolNumberRow
          label={messages.Amount}
          min={0}
          step={1}
          value={amount}
          onChange={setAmount}
        />
        <ToolSelectRow
          label={messages.Unit}
          value={unit}
          options={ownKeys(unitLabelKeys).map(function createOption(value) {
            return { value, label: messages[unitLabelKeys[value]] };
          })}
          onChange={setUnit}
        />
      </IosListSection>
      {unit === "businessDays" ? (
        <WorkweekSection locale={locale} messages={messages} workweek={workweek} />
      ) : null}
      <div aria-live="polite">
        <IosListSection
          className="px-0"
          header={messages.Result}
          footer={
            date && !result
              ? messages["Every day is a weekend day, so no business day can be reached."]
              : null
          }
        >
          {reachableResult ? (
            <>
              <IosValueRow
                label={messages.Date}
                value={formatFullDate(locale, toDayNumber(reachableResult))}
              />
              <IosValueRow label="ISO 8601" monospaceValue value={formatIsoDate(reachableResult)} />
            </>
          ) : (
            <IosValueRow
              label={messages.Result}
              value={messages["Choose dates to see the result."]}
            />
          )}
        </IosListSection>
      </div>
    </>
  );
}
