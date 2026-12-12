"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { StatisticsCalculatorMessageKey } from "./statistics-calculator-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { ToolCopyValueRow } from "../../../../../../components/tools/tool-copy-value-row";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { formatBytes } from "../../../../../../lib/format-bytes";
import { getNumberFormat } from "../../../../../../lib/intl-cache";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import { quantileOfSorted, sortNumbers } from "../shared/describe-numbers";
import { maximumTextCharacters } from "../shared/limits";
import { TextInputPane } from "../shared/text-input-pane";
import { calculateStatistics, parseNumberList, parseWeightedValues } from "./calculate-statistics";
import { StatisticsHistogram } from "./statistics-histogram";

interface StatisticsCalculatorProps {
  readonly locale: string;
  readonly messages: ToolMessages<StatisticsCalculatorMessageKey>;
}

type InputMode = "numbers" | "weighted";

const samples: Readonly<Record<InputMode, string>> = {
  numbers: "12, 15, 15, 18, 21, 22, 22, 22, 25, 27, 30, 31, 34, 38, 41, 45, 52, 96",
  weighted: "92, 0.2\n85, 0.3\n78, 0.3\n64, 0.2",
};

export function StatisticsCalculator({
  locale,
  messages,
}: StatisticsCalculatorProps): React.JSX.Element {
  const [mode, setMode] = useState<InputMode>("numbers");
  const [inputs, setInputs] = useState<Record<InputMode, string>>({ numbers: "", weighted: "" });
  const [customPercentile, setCustomPercentile] = useState(33);
  const input = inputs[mode];
  const debouncedInput = useDebouncedValue(input, 200);
  const isTooLarge = debouncedInput.length > maximumTextCharacters;
  const pairs = mode === "weighted" && !isTooLarge ? parseWeightedValues(debouncedInput) : [];
  const values = isTooLarge
    ? []
    : mode === "weighted"
      ? pairs.map(function readValue(pair) {
          return pair.value;
        })
      : parseNumberList(debouncedInput);
  const statistics = calculateStatistics(
    values,
    mode === "weighted"
      ? pairs.map(function readWeight(pair) {
          return pair.weight;
        })
      : undefined,
  );
  const sorted = Array.from(sortNumbers(values));
  const numberFormat = getNumberFormat(locale, { maximumFractionDigits: 6 });
  const countFormat = getNumberFormat(locale, {});

  function formatValue(value: number | undefined, unavailable: string) {
    return value === undefined || !Number.isFinite(value)
      ? unavailable
      : numberFormat.format(value);
  }

  function setInput(text: string) {
    setInputs({ ...inputs, [mode]: text });
  }

  const footer = isTooLarge
    ? undefined
    : debouncedInput.trim() === ""
      ? messages["Everything runs on this device. Nothing is uploaded."]
      : values.length === 0
        ? messages["No numbers found yet."]
        : formatMessage(
            mode === "weighted"
              ? messages["{count} pairs read."]
              : messages["{count} numbers read."],
            {
              count: countFormat.format(values.length),
            },
          );

  function renderRow(label: string, value: string) {
    return (
      <ToolCopyValueRow
        key={label}
        label={label}
        value={value}
        copyLabel={messages.Copy}
        copiedLabel={messages.Copied}
      />
    );
  }

  const isValidPercentile =
    Number.isFinite(customPercentile) && customPercentile >= 0 && customPercentile <= 100;

  return (
    <>
      <IosSegmentedControl
        label={messages.Mode}
        value={mode}
        options={[
          { value: "numbers", label: messages.Numbers },
          { value: "weighted", label: messages["Values and Weights"] },
        ]}
        onChange={setMode}
      />
      <TextInputPane
        heading={messages.Input}
        value={input}
        size="sm"
        placeholder={
          mode === "weighted"
            ? messages["One value and weight per line, such as 80, 0.3"]
            : messages["Paste numbers separated by commas, spaces, or lines"]
        }
        error={
          isTooLarge
            ? formatMessage(messages["The input is too large. The limit is {size}."], {
                size: formatBytes(maximumTextCharacters),
              })
            : undefined
        }
        footer={footer}
        action={
          <button
            type="button"
            className={iosChipButtonClassName}
            onClick={function toggleSample() {
              setInput(input ? "" : samples[mode]);
            }}
          >
            {input ? messages.Clear : messages.Sample}
          </button>
        }
        onChange={setInput}
      />
      {statistics ? (
        <div aria-live="polite" className="flex flex-col gap-2">
          <IosListSection className="px-0" header={messages.Summary}>
            {renderRow(messages.Count, countFormat.format(statistics.count))}
            {renderRow(messages.Sum, formatValue(statistics.sum, "—"))}
            {renderRow(messages.Mean, formatValue(statistics.mean, "—"))}
            {statistics.weightedMean === undefined
              ? null
              : renderRow(messages["Weighted mean"], formatValue(statistics.weightedMean, "—"))}
            {statistics.weightSum === undefined
              ? null
              : renderRow(messages["Sum of weights"], formatValue(statistics.weightSum, "—"))}
            {renderRow(messages.Median, formatValue(statistics.median, "—"))}
            {renderRow(
              messages.Modes,
              statistics.modes.length > 0
                ? statistics.modes
                    .slice(0, 20)
                    .map(function formatMode(value) {
                      return numberFormat.format(value);
                    })
                    .join(", ")
                : messages["No value repeats."],
            )}
            {renderRow(messages.Minimum, formatValue(statistics.min, "—"))}
            {renderRow(messages.Maximum, formatValue(statistics.max, "—"))}
            {renderRow(messages.Range, formatValue(statistics.range, "—"))}
          </IosListSection>
          <IosListSection className="px-0" header={messages.Spread}>
            {renderRow(
              messages["Sample variance"],
              formatValue(statistics.sampleVariance, messages["Needs at least two numbers."]),
            )}
            {renderRow(
              messages["Sample standard deviation"],
              formatValue(
                statistics.sampleStandardDeviation,
                messages["Needs at least two numbers."],
              ),
            )}
            {renderRow(
              messages["Population variance"],
              formatValue(statistics.populationVariance, "—"),
            )}
            {renderRow(
              messages["Population standard deviation"],
              formatValue(statistics.populationStandardDeviation, "—"),
            )}
            {renderRow(
              messages["Standard error of the mean"],
              formatValue(statistics.standardError, messages["Needs at least two numbers."]),
            )}
          </IosListSection>
          <IosListSection
            className="px-0"
            header={messages["Quartiles and Percentiles"]}
            footer={
              messages[
                "Percentiles interpolate linearly between ranks, the inclusive method of Excel’s PERCENTILE.INC and R’s default."
              ]
            }
          >
            {renderRow(messages["Lower quartile (Q1)"], formatValue(statistics.q1, "—"))}
            {renderRow(messages["Upper quartile (Q3)"], formatValue(statistics.q3, "—"))}
            {renderRow(
              messages["Interquartile range"],
              formatValue(statistics.interquartileRange, "—"),
            )}
            {statistics.percentiles.map(function renderPercentile(entry) {
              return renderRow(
                formatMessage(messages["P{percentile}"], { percentile: entry.percentile }),
                formatValue(entry.value, "—"),
              );
            })}
            <ToolNumberRow
              label={messages["Custom percentile"]}
              value={customPercentile}
              min={0}
              max={100}
              unit="%"
              onChange={setCustomPercentile}
            />
            {isValidPercentile
              ? renderRow(
                  formatMessage(messages["P{percentile}"], {
                    percentile: numberFormat.format(customPercentile),
                  }),
                  formatValue(quantileOfSorted(sorted, customPercentile / 100), "—"),
                )
              : null}
          </IosListSection>
          <IosListSection className="px-0" header={messages.Outliers}>
            {renderRow(messages["Lower fence"], formatValue(statistics.lowerFence, "—"))}
            {renderRow(messages["Upper fence"], formatValue(statistics.upperFence, "—"))}
            {renderRow(
              messages["Outliers beyond 1.5 × IQR"],
              statistics.outliers.length > 0
                ? `${countFormat.format(statistics.outliers.length)}: ${statistics.outliers
                    .slice(0, 20)
                    .map(function formatOutlier(value) {
                      return numberFormat.format(value);
                    })
                    .join(", ")}${statistics.outliers.length > 20 ? "…" : ""}`
                : countFormat.format(0),
            )}
          </IosListSection>
          <IosListSection className="px-0" header={messages["Other Means"]}>
            {renderRow(
              messages["Geometric mean"],
              formatValue(statistics.geometricMean, messages["Needs positive numbers."]),
            )}
            {renderRow(
              messages["Harmonic mean"],
              formatValue(statistics.harmonicMean, messages["Needs positive numbers."]),
            )}
          </IosListSection>
          <IosListSection className="px-0" header={messages.Shape}>
            {renderRow(
              messages.Skewness,
              formatValue(statistics.skewness, messages["Needs more numbers."]),
            )}
            {renderRow(
              messages["Excess kurtosis"],
              formatValue(statistics.kurtosis, messages["Needs more numbers."]),
            )}
          </IosListSection>
          {statistics.count > 1 ? (
            <IosListSection className="px-0" header={messages.Distribution}>
              <StatisticsHistogram
                bins={statistics.histogram}
                label={messages["Histogram of the values"]}
                binLabel={messages["{count} values from {start} to {end}"]}
                formatValue={function formatBinEdge(value) {
                  return numberFormat.format(value);
                }}
              />
            </IosListSection>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
