"use client";
import type * as React from "react";

import { RefreshIcon } from "@workspace/icons/refresh-icon";
import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { HistoryEntry } from "./random-history";
import type { RandomizerMessageKey } from "./randomizer-messages";

import { iosFilledButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { getNumberFormat } from "../../../../../../lib/intl-cache";
import { hasText } from "../../../../../../lib/values";
import { prependHistory } from "./history-limit";
import { RandomHistory } from "./random-history";
import { randomInteger, uniqueIntegers } from "./secure-random";

interface NumberPanelProps {
  readonly locale: string;
  readonly messages: ToolMessages<RandomizerMessageKey>;
}

const largestValue = 1_000_000_000_000;
const maximumCount = 1_000;

function clampInteger(value: number, minimum: number, maximum: number) {
  if (!Number.isFinite(value)) return minimum;
  return Math.min(maximum, Math.max(minimum, Math.trunc(value)));
}

export function NumberPanel({ locale, messages }: NumberPanelProps): React.JSX.Element {
  const [minimum, setMinimum] = useState(1);
  const [maximum, setMaximum] = useState(100);
  const [count, setCount] = useState(1);
  const [noRepeats, setNoRepeats] = useState(true);
  const [sorted, setSorted] = useState(false);
  const [values, setValues] = useState<number[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const low = clampInteger(minimum, -largestValue, largestValue);
  const high = clampInteger(maximum, -largestValue, largestValue);
  const amount = clampInteger(count, 1, maximumCount);
  const numberFormat = getNumberFormat(locale, {});

  let error: string | undefined;
  if (low > high) error = messages["The minimum must not be more than the maximum."];
  else if (noRepeats && amount > high - low + 1) {
    error = messages["There aren’t enough numbers in this range for that many without repeats."];
  }

  function generate() {
    if (hasText(error)) return;
    const drawn = noRepeats
      ? (uniqueIntegers(low, high, amount) ?? [])
      : Array.from({ length: amount }, function drawValue() {
          return randomInteger(low, high);
        });
    const ordered = sorted
      ? drawn.toSorted(function compareNumbers(left, right) {
          return left - right;
        })
      : drawn;
    setValues(ordered);
    setHistory(
      prependHistory(
        history,
        ordered
          .map(function formatValue(value) {
            return numberFormat.format(value);
          })
          .join(", "),
        `${numberFormat.format(low)} – ${numberFormat.format(high)}`,
      ),
    );
  }

  const formattedValues = values.map(function formatValue(value) {
    return numberFormat.format(value);
  });

  return (
    <div className="flex flex-col gap-6">
      <IosListSection className="px-0">
        <ToolNumberRow label={messages.Minimum} step={1} value={minimum} onChange={setMinimum} />
        <ToolNumberRow label={messages.Maximum} step={1} value={maximum} onChange={setMaximum} />
        <ToolNumberRow
          label={messages["How many"]}
          min={1}
          max={maximumCount}
          step={1}
          value={count}
          onChange={setCount}
        />
        <IosSwitchRow
          label={messages["No repeats"]}
          checked={noRepeats}
          onCheckedChange={setNoRepeats}
        />
        <IosSwitchRow
          label={messages["Sort results"]}
          checked={sorted}
          onCheckedChange={setSorted}
        />
      </IosListSection>
      {hasText(error) ? (
        <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
          {error}
        </Text>
      ) : null}
      <button
        type="button"
        className={iosFilledButtonClassName}
        disabled={Boolean(error)}
        onClick={generate}
      >
        <RefreshIcon aria-hidden="true" />
        {messages.Generate}
      </button>
      {values.length > 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-ios-xl bg-ios-grouped-cell p-5">
          <output
            aria-live="polite"
            className={
              values.length === 1
                ? "text-ios-large-title font-bold text-ios-label tabular-nums"
                : "max-h-64 overflow-y-auto text-center text-ios-title3 font-semibold wrap-anywhere text-ios-label tabular-nums"
            }
          >
            {formattedValues.join(", ")}
          </output>
          <ToolCopyButton
            label={messages.Copy}
            copiedLabel={messages.Copied}
            value={values.join("\n")}
          />
        </div>
      ) : null}
      <RandomHistory
        heading={messages.History}
        clearLabel={messages.Clear}
        entries={history}
        onClear={function clearHistory() {
          setHistory([]);
        }}
      />
    </div>
  );
}
