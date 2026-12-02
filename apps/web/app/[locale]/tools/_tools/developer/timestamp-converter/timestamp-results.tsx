"use client";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { TimestampConverterMessageKey } from "./timestamp-converter-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolCopyValueRow } from "../../../../../../components/tools/tool-copy-value-row";
import { getDateTimeFormat, getRelativeTimeFormat } from "../../../../../../lib/intl-cache";
import { formatTimestamp, getRelativeTime } from "./timestamp-formats";

interface TimestampResultsProps {
  epochMilliseconds: number;
  locale: string;
  messages: ToolMessages<TimestampConverterMessageKey>;
  /** `0` until the clock starts, which hides the relative time. */
  now: number;
  timeZone: string;
}

/** Every format of the instant as rows that copy their value when tapped. */
export function TimestampResults({
  epochMilliseconds,
  locale,
  messages,
  now,
  timeZone,
}: TimestampResultsProps) {
  const formats = formatTimestamp(epochMilliseconds, timeZone);
  const relative = getRelativeTime(epochMilliseconds, now);
  const date = new Date(epochMilliseconds);
  const rows: { label: string; value: string; monospace: boolean }[] = [
    {
      label: messages["Full date"],
      value: getDateTimeFormat(locale, { dateStyle: "full", timeStyle: "long", timeZone }).format(
        date,
      ),
      monospace: false,
    },
    {
      label: messages.Relative,
      value: now
        ? getRelativeTimeFormat(locale, { numeric: "auto" }).format(relative.value, relative.unit)
        : "",
      monospace: false,
    },
    { label: messages["Unix seconds"], value: formats.unixSeconds, monospace: true },
    { label: messages["Unix milliseconds"], value: formats.unixMilliseconds, monospace: true },
    { label: messages["Unix microseconds"], value: formats.unixMicroseconds, monospace: true },
    { label: messages["Unix nanoseconds"], value: formats.unixNanoseconds, monospace: true },
    { label: messages["ISO 8601 in UTC"], value: formats.isoUtc, monospace: true },
    { label: messages["ISO 8601 with offset"], value: formats.iso, monospace: true },
    { label: "RFC 3339", value: formats.rfc3339, monospace: true },
    { label: "RFC 2822", value: formats.rfc2822, monospace: true },
    { label: messages["HTTP date"], value: formats.httpDate, monospace: true },
    { label: messages["SQL date and time"], value: formats.sql, monospace: true },
    { label: messages["Excel serial date"], value: formats.excelSerial, monospace: true },
    {
      label: messages["Day of week"],
      value: getDateTimeFormat(locale, { weekday: "long", timeZone }).format(date),
      monospace: false,
    },
    { label: messages["ISO week"], value: formats.isoWeek, monospace: true },
    { label: messages["Day of year"], value: String(formats.dayOfYear), monospace: true },
  ];

  return (
    <IosListSection
      className="px-0"
      header={messages.Results}
      footer={messages["Everything runs on this device. Nothing is uploaded."]}
    >
      {rows.map(function renderRow(row) {
        return (
          <ToolCopyValueRow
            key={row.label}
            label={row.label}
            value={row.value}
            monospace={row.monospace}
            copyLabel={messages.Copy}
            copiedLabel={messages.Copied}
          />
        );
      })}
    </IosListSection>
  );
}
