import type * as React from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ReadonlyValue } from "../../../../../../lib/values";
import type { TimeCalculatorMessageKey } from "./time-calculator-messages";

import { ToolCopyValueRow } from "../../../../../../components/tools/tool-copy-value-row";
import { formatNumber, formatUnitList } from "../shared/format-units";
import { formatClockDuration, formatIsoDuration, splitDuration } from "./time-math";

interface DurationResultsProps {
  readonly locale: string;
  readonly messages: ToolMessages<TimeCalculatorMessageKey>;
  readonly totalSeconds: number;
}

export function DurationResults({ locale, messages, totalSeconds }: DurationResultsProps) {
  const { sign, hours, minutes, seconds } = splitDuration(totalSeconds);
  const words = formatUnitList(locale, [
    [hours, "hour"],
    [minutes, "minute"],
    [seconds, "second"],
  ]);
  const rows = [
    { label: messages.Total, value: formatClockDuration(totalSeconds), monospace: true },
    { label: messages["Hours, minutes, and seconds"], value: sign < 0 ? `−${words}` : words },
    { label: messages["Decimal hours"], value: formatNumber(locale, totalSeconds / 3_600, 4) },
    { label: messages["Total minutes"], value: formatNumber(locale, totalSeconds / 60, 2) },
    { label: messages["Total seconds"], value: formatNumber(locale, totalSeconds, 3) },
    { label: "ISO 8601", value: formatIsoDuration(totalSeconds), monospace: true },
  ];

  return rows.map(function renderRow<RowType extends (typeof rows)[number]>(
    row: ReadonlyValue<RowType>,
  ): React.JSX.Element {
    return (
      <ToolCopyValueRow
        key={row.label}
        label={row.label}
        value={row.value}
        monospace={row.monospace ?? false}
        copyLabel={messages.Copy}
        copiedLabel={messages.Copied}
      />
    );
  });
}
