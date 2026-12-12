"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { DateCalculatorMessageKey } from "./date-calculator-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { formatUnit, formatUnitList } from "../shared/format-units";
import { useTodayIso } from "../shared/use-today";
import { differenceBetween, parseIsoDate } from "./date-math";

interface DateDifferencePanelProps {
  readonly locale: string;
  readonly messages: ToolMessages<DateCalculatorMessageKey>;
}

export function DateDifferencePanel({
  locale,
  messages,
}: DateDifferencePanelProps): React.JSX.Element {
  const todayIso = useTodayIso();
  const [startText, setStartText] = useState<string | null>(null);
  const [endText, setEndText] = useState<string | null>(null);
  const [includeEndDate, setIncludeEndDate] = useState(false);
  const startValue = startText ?? todayIso;
  const endValue = endText ?? todayIso;
  const start = parseIsoDate(startValue);
  const end = parseIsoDate(endValue);
  const difference = start && end ? differenceBetween(start, end, includeEndDate) : undefined;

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
      <div aria-live="polite">
        <IosListSection
          className="px-0"
          header={messages.Result}
          footer={
            difference?.sign === -1 ? messages["The end date is before the start date."] : null
          }
        >
          {difference ? (
            <>
              <IosValueRow
                label={messages.Difference}
                value={formatUnitList(locale, [
                  [difference.years, "year"],
                  [difference.months, "month"],
                  [difference.days, "day"],
                ])}
              />
              <IosValueRow
                label={messages["Total days"]}
                value={formatUnit(locale, difference.totalDays, "day")}
              />
              <IosValueRow
                label={messages["In weeks"]}
                value={formatUnitList(locale, [
                  [Math.floor(difference.totalDays / 7), "week"],
                  [difference.totalDays % 7, "day"],
                ])}
              />
              <IosValueRow
                label={messages["In hours"]}
                value={formatUnit(locale, difference.totalDays * 24, "hour")}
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
