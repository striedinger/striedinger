"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { TimestampConverterMessageKey } from "./timestamp-converter-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolCopyValueRow } from "../../../../../../components/tools/tool-copy-value-row";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import { useNow } from "../../utilities/shared/use-now";
import { listTimeZones, useLocalTimeZone } from "../encoding-shared/use-local-time-zone";
import {
  parseTimestamp,
  timestampUnits,
  toDateTimeLocalValue,
  type DetectedFormat,
  type TimestampUnit,
} from "./timestamp-formats";
import { TimestampResults } from "./timestamp-results";

interface TimestampConverterProps {
  readonly locale: string;
  readonly messages: ToolMessages<TimestampConverterMessageKey>;
}

const unitLabels = {
  auto: "Auto",
  seconds: "Seconds",
  milliseconds: "Milliseconds",
  microseconds: "Microseconds",
  nanoseconds: "Nanoseconds",
} as const satisfies Record<TimestampUnit, TimestampConverterMessageKey>;

const detectedLabels = {
  seconds: "Unix seconds",
  milliseconds: "Unix milliseconds",
  microseconds: "Unix microseconds",
  nanoseconds: "Unix nanoseconds",
  "iso-8601": null,
  "rfc-2822": null,
  "date-text": "Date text",
} as const satisfies Record<DetectedFormat, TimestampConverterMessageKey | null>;

const invariantDetectedLabels: Readonly<Partial<Record<DetectedFormat, string>>> = {
  "iso-8601": "ISO 8601",
  "rfc-2822": "RFC 2822",
};

export function TimestampConverter({
  locale,
  messages,
}: TimestampConverterProps): React.JSX.Element {
  const [input, setInput] = useState("");
  const [unit, setUnit] = useState<TimestampUnit>("auto");
  const [selectedTimeZone, setSelectedTimeZone] = useState<string | null>(null);
  const localTimeZone = useLocalTimeZone();
  const timeZone = selectedTimeZone ?? localTimeZone;
  const now = useNow(1_000);
  const debouncedInput = useDebouncedValue(input, 150);
  const parsed = parseTimestamp(debouncedInput, unit, timeZone);
  const hasInput = debouncedInput.trim().length > 0;
  let epochMilliseconds: number | null = null;
  if (parsed) epochMilliseconds = parsed.epochMilliseconds;
  else if (!hasInput && now > 0) epochMilliseconds = now;
  const detectedKey = parsed ? detectedLabels[parsed.detected] : null;
  const detectedLabel = parsed
    ? detectedKey === null
      ? (invariantDetectedLabels[parsed.detected] ?? "")
      : messages[detectedKey]
    : "";

  let inputFooter = messages["Leave empty to convert the current time."];
  if (hasInput) {
    inputFooter = parsed
      ? formatMessage(messages["Detected: {format}"], { format: detectedLabel })
      : messages["This is not a date or timestamp this tool can read."];
  }

  return (
    <>
      <IosListSection
        className="px-0"
        header={messages.Now}
        footer={
          <button
            type="button"
            className={iosChipButtonClassName}
            disabled={now === 0}
            onClick={function useCurrentTime() {
              setInput(String(Math.floor(Date.now() / 1_000)));
              setUnit("auto");
            }}
          >
            {messages["Use Current Time"]}
          </button>
        }
      >
        <ToolCopyValueRow
          label={messages["Unix seconds"]}
          value={now ? String(Math.floor(now / 1_000)) : ""}
          monospace
          copyLabel={messages.Copy}
          copiedLabel={messages.Copied}
        />
        <ToolCopyValueRow
          label={messages["Unix milliseconds"]}
          value={now ? String(now) : ""}
          monospace
          copyLabel={messages.Copy}
          copiedLabel={messages.Copied}
        />
      </IosListSection>
      <IosListSection
        className="px-0"
        header={messages.Input}
        footer={
          <Text
            as="span"
            role={hasInput && !parsed ? "alert" : undefined}
            className={hasInput && !parsed ? "text-ios-red" : undefined}
          >
            {inputFooter}
          </Text>
        }
      >
        <ToolTextInputRow
          label={messages["Timestamp or date"]}
          monospace
          value={input}
          placeholder="1767225600"
          onChange={setInput}
        />
        <ToolSelectRow
          label={messages.Unit}
          value={unit}
          options={timestampUnits.map(function createOption(value) {
            return { value, label: messages[unitLabels[value]] };
          })}
          onChange={setUnit}
        />
        <ToolSelectRow
          label={messages["Time zone"]}
          value={timeZone}
          options={listTimeZones().map(function createOption(value) {
            return { value, label: value.replaceAll("_", " ") };
          })}
          onChange={setSelectedTimeZone}
        />
        <ToolTextInputRow
          label={messages["Pick a date and time"]}
          type="datetime-local"
          value={
            epochMilliseconds === null ? "" : toDateTimeLocalValue(epochMilliseconds, timeZone)
          }
          onChange={function pickDateTime(value) {
            if (!value) return;
            setInput(value.length === 16 ? `${value}:00` : value);
            setUnit("auto");
          }}
        />
      </IosListSection>
      {epochMilliseconds === null ? null : (
        <TimestampResults
          epochMilliseconds={epochMilliseconds}
          timeZone={timeZone}
          now={now}
          locale={locale}
          messages={messages}
        />
      )}
    </>
  );
}
