"use client";
import type * as React from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { CronHelperMessageKey } from "./cron-helper-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { cronFieldNames, expandCronMacro, type CronFieldName } from "./cron-expression";
import { cronFieldLabels } from "./cron-labels";

interface CronFieldRowsProps {
  readonly expression: string;
  readonly messages: ToolMessages<CronHelperMessageKey>;
  readonly onChange: (expression: string) => void;
}

const fieldHints: Readonly<Record<CronFieldName, string>> = {
  second: "0-59",
  minute: "0-59",
  hour: "0-23",
  "day-of-month": "1-31, L, 15W",
  month: "1-12, JAN-DEC",
  "day-of-week": "0-7, MON-FRI, 5L, 1#2",
};

export function CronFieldRows({
  expression,
  messages,
  onChange,
}: CronFieldRowsProps): React.JSX.Element {
  const parts = expandCronMacro(expression).split(/\s+/u).filter(Boolean);
  const hasSeconds = parts.length === 6;
  const fields = cronFieldNames.filter(function isShown(field) {
    return hasSeconds || field !== "second";
  });
  const values = hasSeconds ? parts : parts.slice(0, 5);

  function updateField(index: number, value: string) {
    const nextValues = fields.map(function readValue(_field, fieldIndex) {
      return fieldIndex === index ? value.replaceAll(/\s+/gu, "") : (values[fieldIndex] ?? "*");
    });
    onChange(nextValues.join(" "));
  }

  return (
    <IosListSection
      className="px-0"
      header={messages.Fields}
      footer={
        messages[
          "Use * for any value, lists (1,15), ranges (1-5), steps (*/10), names (MON, JAN), and L, W, or # for days."
        ]
      }
    >
      <IosSwitchRow
        label={messages["Include seconds"]}
        checked={hasSeconds}
        onCheckedChange={function toggleSeconds(includeSeconds) {
          const fiveFields = fields.map(function readValue(_field, index) {
            return values[index] ?? "*";
          });
          onChange(includeSeconds ? ["0", ...fiveFields].join(" ") : fiveFields.slice(1).join(" "));
        }}
      />
      {fields.map(function renderField(field, index) {
        return (
          <ToolTextInputRow
            key={field}
            label={messages[cronFieldLabels[field]]}
            monospace
            value={values[index] ?? ""}
            placeholder={fieldHints[field]}
            onChange={function updateValue(value) {
              updateField(index, value);
            }}
          />
        );
      })}
    </IosListSection>
  );
}
