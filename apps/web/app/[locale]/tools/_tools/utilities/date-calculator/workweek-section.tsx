"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { DateCalculatorMessageKey } from "./date-calculator-messages";

import { IosGroupedPane } from "../../../../../../components/ios/ios-grouped-pane";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { formatWeekday } from "./date-formatting";

export interface Workweek {
  readonly holidays: {
    readonly dayNumbers: ReadonlySet<number>;
    readonly invalid: readonly string[];
  };
  readonly holidaysText: string;
  readonly onHolidaysTextChange: (text: string) => void;
  readonly onWeekendDaysChange: (days: ReadonlySet<number>) => void;
  readonly weekendDays: ReadonlySet<number>;
}

interface WorkweekSectionProps {
  readonly locale: string;
  readonly messages: ToolMessages<DateCalculatorMessageKey>;
  readonly workweek: Workweek;
}

const mondayFirstWeekdays = [1, 2, 3, 4, 5, 6, 0] as const;

export function WorkweekSection({
  locale,
  messages,
  workweek,
}: WorkweekSectionProps): React.JSX.Element {
  const { holidays, weekendDays } = workweek;

  return (
    <>
      <IosGroupedPane heading={messages["Weekend days"]} headingId="date-weekend-days">
        <div className="grid grid-cols-7 gap-1.5 rounded-ios-xl bg-ios-grouped-cell p-2">
          {mondayFirstWeekdays.map(function renderWeekday(weekday) {
            const isWeekend = weekendDays.has(weekday);
            return (
              <button
                key={weekday}
                type="button"
                aria-pressed={isWeekend}
                aria-label={formatWeekday(locale, weekday, "long")}
                className={cn(
                  "h-9 min-w-0 truncate rounded-ios-sm text-ios-footnote font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/50",
                  isWeekend ? "bg-ios-tint text-white" : "bg-ios-fill text-ios-label",
                )}
                onClick={function toggleWeekday() {
                  const next = new Set(weekendDays);
                  if (isWeekend) next.delete(weekday);
                  else next.add(weekday);
                  workweek.onWeekendDaysChange(next);
                }}
              >
                {formatWeekday(locale, weekday, "short")}
              </button>
            );
          })}
        </div>
      </IosGroupedPane>
      <ToolTextPane
        heading={messages.Holidays}
        size="sm"
        monospace
        value={workweek.holidaysText}
        placeholder={messages["One date per line, such as 2026-12-25"]}
        invalid={holidays.invalid.length > 0}
        onChange={workweek.onHolidaysTextChange}
        footer={
          holidays.invalid.length > 0 ? (
            <Text role="alert" className="text-ios-footnote text-ios-red">
              {formatMessage(messages["These are not dates in YYYY-MM-DD form: {dates}"], {
                dates: holidays.invalid.slice(0, 5).join(", "),
              })}
            </Text>
          ) : null
        }
      />
    </>
  );
}
