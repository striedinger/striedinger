"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { TimeCalculatorMessageKey } from "./time-calculator-messages";

import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { AddToTimePanel } from "./add-to-time-panel";
import { DurationSumPanel } from "./duration-sum-panel";
import { TimeSpanPanel } from "./time-span-panel";

type TimeMode = "durations" | "between" | "add";

interface TimeCalculatorProps {
  readonly locale: string;
  readonly messages: ToolMessages<TimeCalculatorMessageKey>;
}

export function TimeCalculator({ locale, messages }: TimeCalculatorProps): React.JSX.Element {
  const [mode, setMode] = useState<TimeMode>("durations");

  return (
    <>
      <IosSegmentedControl
        label={messages.Mode}
        value={mode}
        options={[
          { value: "durations", label: messages.Durations },
          { value: "between", label: messages["Between times"] },
          { value: "add", label: messages["Add to a time"] },
        ]}
        onChange={setMode}
      />
      {mode === "durations" ? <DurationSumPanel locale={locale} messages={messages} /> : null}
      {mode === "between" ? <TimeSpanPanel locale={locale} messages={messages} /> : null}
      {mode === "add" ? <AddToTimePanel locale={locale} messages={messages} /> : null}
    </>
  );
}
