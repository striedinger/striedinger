"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { DateCalculatorMessageKey } from "./date-calculator-messages";

import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { AddDatePanel } from "./add-date-panel";
import { AgePanel } from "./age-panel";
import { BusinessDaysPanel } from "./business-days-panel";
import { DateDifferencePanel } from "./date-difference-panel";
import { parseDateList } from "./date-math";
import { WeekNumberPanel } from "./week-number-panel";

type DateMode = "difference" | "business" | "add" | "age" | "week";

interface DateCalculatorProps {
  readonly locale: string;
  readonly messages: ToolMessages<DateCalculatorMessageKey>;
}

export function DateCalculator({ locale, messages }: DateCalculatorProps): React.JSX.Element {
  const [mode, setMode] = useState<DateMode>("difference");
  const [weekendDays, setWeekendDays] = useState<ReadonlySet<number>>(new Set([0, 6]));
  const [holidaysText, setHolidaysText] = useState("");
  const holidays = parseDateList(holidaysText);
  const workweek = {
    weekendDays,
    holidaysText,
    holidays,
    onWeekendDaysChange: setWeekendDays,
    onHolidaysTextChange: setHolidaysText,
  };

  return (
    <>
      <IosSegmentedControl
        label={messages.Mode}
        value={mode}
        options={[
          { value: "difference", label: messages.Difference },
          { value: "business", label: messages.Workdays },
          { value: "add", label: messages.Add },
          { value: "age", label: messages.Age },
          { value: "week", label: messages.Week },
        ]}
        onChange={setMode}
      />
      {mode === "difference" ? <DateDifferencePanel locale={locale} messages={messages} /> : null}
      {mode === "business" ? (
        <BusinessDaysPanel locale={locale} messages={messages} workweek={workweek} />
      ) : null}
      {mode === "add" ? (
        <AddDatePanel locale={locale} messages={messages} workweek={workweek} />
      ) : null}
      {mode === "age" ? <AgePanel locale={locale} messages={messages} /> : null}
      {mode === "week" ? <WeekNumberPanel locale={locale} messages={messages} /> : null}
    </>
  );
}
