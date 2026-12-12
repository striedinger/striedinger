"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { DateCalculatorMessageKey } from "./date-calculator-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { formatNumber, formatUnit, formatUnitList } from "../shared/format-units";
import { useTodayIso } from "../shared/use-today";
import { formatFullDate, formatWeekday } from "./date-formatting";
import { calculateAge, getWeekday, parseIsoDate, toDayNumber } from "./date-math";

interface AgePanelProps {
  readonly locale: string;
  readonly messages: ToolMessages<DateCalculatorMessageKey>;
}

export function AgePanel({ locale, messages }: AgePanelProps): React.JSX.Element {
  const todayIso = useTodayIso();
  const [birthText, setBirthText] = useState("2000-01-01");
  const [onText, setOnText] = useState<string | null>(null);
  const onValue = onText ?? todayIso;
  const birth = parseIsoDate(birthText);
  const onDate = parseIsoDate(onValue);
  const age = birth && onDate ? calculateAge(birth, onDate) : undefined;

  return (
    <>
      <IosListSection className="px-0">
        <ToolTextInputRow
          type="date"
          label={messages["Date of birth"]}
          value={birthText}
          onChange={setBirthText}
        />
        <ToolTextInputRow
          type="date"
          label={messages["Age on"]}
          value={onValue}
          onChange={setOnText}
        />
      </IosListSection>
      <div aria-live="polite">
        <IosListSection
          className="px-0"
          header={messages.Result}
          footer={
            birth && onDate && !age ? messages["The date of birth is after the other date."] : null
          }
        >
          {age && birth ? (
            <>
              <IosValueRow
                label={messages.Age}
                value={formatUnitList(locale, [
                  [age.difference.years, "year"],
                  [age.difference.months, "month"],
                  [age.difference.days, "day"],
                ])}
              />
              <IosValueRow
                label={messages["Next birthday"]}
                value={
                  age.daysUntilNextBirthday === 0
                    ? messages["Happy birthday!"]
                    : `${formatFullDate(locale, age.nextBirthday)} · ${formatUnit(locale, age.daysUntilNextBirthday, "day")}`
                }
              />
              <IosValueRow
                label={messages["Age at next birthday"]}
                value={formatNumber(locale, age.nextAge)}
              />
              <IosValueRow
                label={messages["Day of the week born"]}
                value={formatWeekday(locale, getWeekday(toDayNumber(birth)), "long")}
              />
              <IosValueRow
                label={messages["Total months"]}
                value={formatUnit(locale, age.totalMonths, "month")}
              />
              <IosValueRow
                label={messages["Total weeks"]}
                value={formatUnit(locale, Math.floor(age.difference.totalDays / 7), "week")}
              />
              <IosValueRow
                label={messages["Total days"]}
                value={formatUnit(locale, age.difference.totalDays, "day")}
              />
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
