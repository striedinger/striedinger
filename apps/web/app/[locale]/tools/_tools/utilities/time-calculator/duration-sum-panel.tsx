"use client";
import type * as React from "react";

import { TrashIcon } from "@workspace/icons/trash-icon";
import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { TimeCalculatorMessageKey } from "./time-calculator-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { DurationResults } from "./duration-results";
import { parseDuration } from "./time-math";

interface DurationRow {
  readonly id: number;
  readonly sign: 1 | -1;
  readonly text: string;
}

interface DurationSumPanelProps {
  readonly locale: string;
  readonly messages: ToolMessages<TimeCalculatorMessageKey>;
}

const maximumRows = 50;

export function DurationSumPanel({ locale, messages }: DurationSumPanelProps): React.JSX.Element {
  const [rows, setRows] = useState<readonly DurationRow[]>([
    { id: 1, sign: 1, text: "1h 30m" },
    { id: 2, sign: 1, text: "0:45:00" },
  ]);
  const parsedRows = rows.map(function parseRow(row) {
    return { ...row, seconds: parseDuration(row.text) };
  });
  const hasInvalidRow = parsedRows.some(function isInvalid(row: {
    readonly seconds: number | undefined;
    readonly id: number;
    readonly sign: 1 | -1;
    readonly text: string;
  }) {
    return row.text.trim() !== "" && row.seconds === undefined;
  });
  const total = parsedRows.reduce(function addRow(
    sum,
    row: {
      readonly seconds: number | undefined;
      readonly id: number;
      readonly sign: 1 | -1;
      readonly text: string;
    },
  ) {
    return sum + row.sign * (row.seconds ?? 0);
  }, 0);

  function updateRow(id: number, change: Partial<DurationRow>) {
    setRows(function replaceRow(current) {
      return current.map(function applyChange(row) {
        return row.id === id ? { ...row, ...change } : row;
      });
    });
  }

  return (
    <>
      <IosListSection
        className="px-0"
        footer={
          <span className={cn(hasInvalidRow && "text-ios-red")}>
            {messages["Use 1:30:00, 1h 30m, PT1H30M, or minutes."]}
          </span>
        }
      >
        {parsedRows.map(function renderRow(
          row: {
            readonly seconds: number | undefined;
            readonly id: number;
            readonly sign: 1 | -1;
            readonly text: string;
          },
          index,
        ) {
          const isInvalid = row.text.trim() !== "" && row.seconds === undefined;
          const label = formatMessage(messages["Duration {number}"], { number: index + 1 });
          return (
            <li
              key={row.id}
              className="relative flex min-h-11 items-center gap-2 px-2 py-1.5 not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-4 not-last:after:h-px not-last:after:scale-y-50 not-last:after:bg-ios-separator"
            >
              <button
                type="button"
                aria-label={
                  row.sign > 0 ? messages["Add this duration"] : messages["Subtract this duration"]
                }
                aria-pressed={row.sign < 0}
                className="flex size-9 shrink-0 items-center justify-center rounded-full text-ios-title3 font-semibold text-ios-tint outline-none focus-visible:bg-ios-fill active:bg-ios-fill"
                onClick={function toggleSign() {
                  updateRow(row.id, { sign: row.sign > 0 ? -1 : 1 });
                }}
              >
                <span aria-hidden="true">{row.sign > 0 ? "+" : "−"}</span>
              </button>
              <input
                aria-label={label}
                aria-invalid={isInvalid || undefined}
                value={row.text}
                placeholder="1h 30m"
                autoComplete="off"
                spellCheck={false}
                className={cn(
                  "min-w-0 flex-1 bg-transparent font-mono text-ios-body tabular-nums caret-ios-tint outline-none placeholder:text-ios-tertiary-label",
                  isInvalid ? "text-ios-red" : "text-ios-label",
                )}
                onChange={function updateText(event: {
                  readonly currentTarget: { readonly value: string };
                }) {
                  updateRow(row.id, { text: event.currentTarget.value });
                }}
              />
              <button
                type="button"
                aria-label={`${messages.Remove} ${label}`}
                disabled={rows.length <= 1}
                className="flex size-9 shrink-0 items-center justify-center rounded-full text-ios-red outline-none focus-visible:bg-ios-fill active:bg-ios-fill disabled:text-ios-tertiary-label [&_svg]:size-4.5"
                onClick={function removeRow() {
                  setRows(function withoutRow(current) {
                    return current.filter(function keepRow(candidate) {
                      return candidate.id !== row.id;
                    });
                  });
                }}
              >
                <TrashIcon aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </IosListSection>
      <button
        type="button"
        disabled={rows.length >= maximumRows}
        className={cn(iosChipButtonClassName, "self-start")}
        onClick={function addRow() {
          setRows(function appendRow(current) {
            const nextId =
              Math.max(
                0,
                ...current.map(function mapSelectId(entryValue) {
                  return selectId(entryValue);
                }),
              ) + 1;
            return [...current, { id: nextId, sign: 1, text: "" }];
          });
        }}
      >
        {messages["Add Duration"]}
      </button>
      <div aria-live="polite">
        <IosListSection className="px-0" header={messages.Result}>
          <DurationResults locale={locale} messages={messages} totalSeconds={total} />
        </IosListSection>
      </div>
    </>
  );
}

function selectId(row: DurationRow) {
  return row.id;
}
