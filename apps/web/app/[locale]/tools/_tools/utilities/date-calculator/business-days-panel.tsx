"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { DateCalculatorMessageKey } from "./date-calculator-messages";
import type { Workweek } from "./workweek-section";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { formatUnit } from "../shared/format-units";
import { useTodayIso } from "../shared/use-today";
import { countBusinessDays, parseIsoDate } from "./date-math";
import { WorkweekSection } from "./workweek-section";

interface BusinessDaysPanelProps {
  readonly locale: string;
  readonly messages: ToolMessages<DateCalculatorMessageKey>;
  readonly workweek: Workweek;
}

export function BusinessDaysPanel({
  locale,
  messages,
  workweek,
}: BusinessDaysPanelProps): React.JSX.Element {
  const todayIso = useTodayIso();
  const [startText, setStartText] = useState<string | null>(null);
  const [endText, setEndText] = useState<string | null>(null);
  const [includeEndDate, setIncludeEndDate] = useState(true);
  const startValue = startText ?? todayIso;
  const endValue = endText ?? todayIso;
  const start = parseIsoDate(startValue);
  const end = parseIsoDate(endValue);
  const count =
    start && end
      ? countBusinessDays(start, end, includeEndDate, {
          weekendDays: workweek.weekendDays,
          holidays: workweek.holidays.dayNumbers,
        })
      : undefined;

  return (
    <>
      <IosListSection className="px-0">
        <ToolTextInputRow
          type="date"
          label={messages["Start date"]}
          value={startValue}
          onChange={setStartText}
        />
        <ToolTextInputRow
          type="date"
          label={messages["End date"]}
          value={endValue}
          onChange={setEndText}
        />
        <IosSwitchRow
          label={messages["Include end date"]}
          checked={includeEndDate}
          onCheckedChange={setIncludeEndDate}
        />
      </IosListSection>
      <WorkweekSection locale={locale} messages={messages} workweek={workweek} />
      <div aria-live="polite">
        <IosListSection className="px-0" header={messages.Result}>
          {count ? (
            <>
              <IosValueRow
                label={messages["Business days"]}
                value={formatUnit(locale, count.businessDays, "day")}
              />
              <IosValueRow
                label={messages["Weekend days"]}
                value={formatUnit(locale, count.weekendDays, "day")}
              />
              <IosValueRow
                label={messages["Holidays on workdays"]}
                value={formatUnit(locale, count.holidays, "day")}
              />
              <IosValueRow
                label={messages["Calendar days"]}
                value={formatUnit(locale, count.calendarDays, "day")}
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
