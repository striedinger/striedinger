"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { TimeCalculatorMessageKey } from "./time-calculator-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { getDateTimeFormat, getRelativeTimeFormat } from "../../../../../../lib/intl-cache";
import { addToClockTime, parseClockTime, parseDuration } from "./time-math";

interface AddToTimePanelProps {
  readonly locale: string;
  readonly messages: ToolMessages<TimeCalculatorMessageKey>;
}

export function AddToTimePanel({ locale, messages }: AddToTimePanelProps): React.JSX.Element {
  const [timeText, setTimeText] = useState("09:00");
  const [durationText, setDurationText] = useState("2h 45m");
  const [operation, setOperation] = useState<"add" | "subtract">("add");
  const time = parseClockTime(timeText);
  const duration = parseDuration(durationText);
  const result =
    time !== undefined && duration !== undefined
      ? addToClockTime(time, operation === "add" ? duration : -duration)
      : undefined;

  return (
    <>
      <IosListSection className="px-0">
        <ToolTextInputRow
          type="time"
          label={messages.Time}
          value={timeText}
          onChange={setTimeText}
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
      <IosListSection
        className="px-0"
        footer={messages["Use 1:30:00, 1h 30m, PT1H30M, or minutes."]}
      >
        <ToolTextInputRow
          label={messages.Duration}
          monospace
          value={durationText}
          placeholder="1h 30m"
          onChange={setDurationText}
        />
      </IosListSection>
      <div aria-live="polite">
        <IosListSection className="px-0" header={messages.Result}>
          {result ? (
            <>
              <IosValueRow
                label={messages.Time}
                value={getDateTimeFormat(locale, {
                  timeStyle: result.timeSeconds % 60 === 0 ? "short" : "medium",
                  timeZone: "UTC",
                }).format(result.timeSeconds * 1_000)}
              />
              <IosValueRow
                label={messages.Day}
                value={
                  result.dayOffset === 0
                    ? messages["Same day"]
                    : getRelativeTimeFormat(locale, { numeric: "auto" }).format(
                        result.dayOffset,
                        "day",
                      )
                }
              />
            </>
          ) : (
            <IosValueRow
              label={messages.Result}
              value={messages["Enter a duration to see the result."]}
            />
          )}
        </IosListSection>
      </div>
    </>
  );
}
