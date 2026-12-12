"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { TimeCalculatorMessageKey } from "./time-calculator-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { DurationResults } from "./duration-results";
import { parseClockTime, timeBetween } from "./time-math";

interface TimeSpanPanelProps {
  readonly locale: string;
  readonly messages: ToolMessages<TimeCalculatorMessageKey>;
}

export function TimeSpanPanel({ locale, messages }: TimeSpanPanelProps): React.JSX.Element {
  const [startText, setStartText] = useState("09:00");
  const [endText, setEndText] = useState("17:30");
  const start = parseClockTime(startText);
  const end = parseClockTime(endText);
  const span = start !== undefined && end !== undefined ? timeBetween(start, end) : undefined;

  return (
    <>
      <IosListSection className="px-0">
        <ToolTextInputRow
          type="time"
          label={messages["Start time"]}
          value={startText}
          onChange={setStartText}
        />
        <ToolTextInputRow
          type="time"
          label={messages["End time"]}
          value={endText}
          onChange={setEndText}
        />
      </IosListSection>
      <div aria-live="polite">
        <IosListSection
          className="px-0"
          header={messages.Result}
          footer={(span?.overnight ?? false) ? messages["Ends the next day."] : null}
        >
          {span ? (
            <DurationResults locale={locale} messages={messages} totalSeconds={span.seconds} />
          ) : null}
        </IosListSection>
      </div>
    </>
  );
}
