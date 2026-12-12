"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { DateCalculatorMessageKey } from "./date-calculator-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { ToolCopyValueRow } from "../../../../../../components/tools/tool-copy-value-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { formatNumber } from "../shared/format-units";
import { useTodayIso } from "../shared/use-today";
import { formatDayRange } from "./date-formatting";
import { getWeekDetails, parseIsoDate } from "./date-math";

interface WeekNumberPanelProps {
  readonly locale: string;
  readonly messages: ToolMessages<DateCalculatorMessageKey>;
}

export function WeekNumberPanel({ locale, messages }: WeekNumberPanelProps): React.JSX.Element {
  const todayIso = useTodayIso();
  const [dateText, setDateText] = useState<string | null>(null);
  const dateValue = dateText ?? todayIso;
  const date = parseIsoDate(dateValue);
  const details = date ? getWeekDetails(date) : undefined;
  const week = details ? String(details.week).padStart(2, "0") : "";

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
      <div aria-live="polite">
        <IosListSection className="px-0" header={messages.Result}>
          {details ? (
            <>
              <ToolCopyValueRow
                label={messages["ISO week"]}
                value={`W${week}`}
                copyLabel={messages.Copy}
                copiedLabel={messages.Copied}
              />
              <IosValueRow
                label={messages["Week-numbering year"]}
                value={String(details.weekYear)}
              />
              <ToolCopyValueRow
                label={messages["ISO week date"]}
                value={`${details.weekYear}-W${week}-${details.isoWeekday}`}
                monospace
                copyLabel={messages.Copy}
                copiedLabel={messages.Copied}
              />
              <IosValueRow
                label={messages["Week runs"]}
                value={formatDayRange(locale, details.weekStart, details.weekEnd)}
              />
              <IosValueRow
                label={messages["Day of the year"]}
                value={`${formatNumber(locale, details.dayOfYear)} / ${formatNumber(locale, details.daysInYear)}`}
              />
              <IosValueRow label={messages.Quarter} value={`Q${details.quarter}`} />
              <IosValueRow
                label={messages["Weeks in this year"]}
                value={formatNumber(locale, details.weeksInWeekYear)}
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
