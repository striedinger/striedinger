"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ColorBlindnessMessageKey } from "./color-blindness-simulator-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import { type ReadonlyValue, occurrenceKey } from "../../../../../../lib/values";
import { formatHexColor, parseHexColor, type RgbColor } from "../generators-shared/color-math";
import {
  findConfusablePairs,
  getVisionMatrix,
  simulateColor,
  visionTypes,
} from "./simulate-color-vision";
import { visionTypeLabels } from "./vision-type-labels";

interface PaletteSimulationProps {
  readonly messages: ToolMessages<ColorBlindnessMessageKey>;
  readonly severity: number;
}

const samplePalette = "#d62828\n#f77f00\n#fcbf49\n#2a9d8f\n#4c956c\n#3a86ff";
const maxColors = 24;

function parsePalette(text: string) {
  const colors: RgbColor[] = [];
  const invalid: string[] = [];
  for (const token of text.split(/[\s,;]+/u)) {
    if (!token) continue;
    const color = parseHexColor(token);
    if (color) colors.push(color);
    else invalid.push(token);
  }
  return { colors: colors.slice(0, maxColors), invalid };
}

export function PaletteSimulation({
  messages,
  severity,
}: PaletteSimulationProps): React.JSX.Element {
  const [text, setText] = useState(samplePalette);
  const debouncedText = useDebouncedValue(text, 200);
  const { colors, invalid } = parsePalette(debouncedText);
  const rows = [
    { key: "original", name: messages.Original, colors },
    ...visionTypes.map(function simulateRow(type) {
      const matrix = getVisionMatrix(type, severity);
      return {
        key: type,
        name: messages[visionTypeLabels[type].name],
        colors: colors.map(function simulateEntry(color) {
          return simulateColor(color, matrix);
        }),
      };
    }),
  ];
  const warnings = visionTypes.flatMap(function collectWarnings(type) {
    return findConfusablePairs(colors, type, severity).map(function describePair(pair) {
      return {
        key: `${type}-${pair.first}-${pair.second}`,
        type: messages[visionTypeLabels[type].name],
        text: formatMessage(messages["{first} and {second} (ΔE {difference})"], {
          first: formatHexColor(colors[pair.first] ?? [0, 0, 0]),
          second: formatHexColor(colors[pair.second] ?? [0, 0, 0]),
          difference: pair.difference.toFixed(1),
        }),
      };
    });
  });

  return (
    <>
      <ToolTextPane
        heading={messages.Colors}
        value={text}
        monospace
        size="sm"
        onChange={setText}
        footer={
          <>
            <Text className="text-ios-footnote text-ios-secondary-label">
              {messages["One HEX color per line, or separated by commas or spaces."]}
            </Text>
            {invalid.length > 0 ? (
              <Text role="alert" className="text-ios-footnote text-ios-red">
                {formatMessage(messages["Not a color: {value}"], { value: invalid.join(", ") })}
              </Text>
            ) : null}
          </>
        }
      />
      {colors.length > 0 ? (
        <ul
          className="m-0 flex list-none flex-col overflow-hidden rounded-ios-xl bg-ios-grouped-cell p-0"
          aria-live="polite"
        >
          {rows.map(function renderRow<RowType extends (typeof rows)[number]>(
            row: ReadonlyValue<RowType>,
          ) {
            const nextKey = occurrenceKey();
            return (
              <li
                key={row.key}
                className="relative flex flex-col gap-2 px-4 py-3 not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-4 not-last:after:h-px not-last:after:scale-y-50 not-last:after:bg-ios-separator sm:flex-row sm:items-center"
              >
                <Text
                  as="span"
                  className="text-ios-subheadline font-medium text-ios-label sm:w-36 sm:shrink-0"
                >
                  {row.name}
                </Text>
                <span className="flex flex-1 gap-1">
                  {row.colors.map(function renderSwatch(color) {
                    const hex = formatHexColor(color);
                    return (
                      <span
                        key={nextKey(hex)}
                        title={hex}
                        className="h-9 min-w-0 flex-1 rounded-ios-xs ring-1 ring-ios-separator ring-inset"
                        style={{ backgroundColor: hex }}
                      />
                    );
                  })}
                </span>
              </li>
            );
          })}
        </ul>
      ) : null}
      {colors.length < 2 ? (
        <Text className="px-5 text-ios-footnote text-ios-secondary-label">
          {messages["Add at least two colors to compare them."]}
        </Text>
      ) : (
        <IosListSection
          className="px-0"
          header={messages["Hard to Tell Apart"]}
          footer={
            messages[
              "Pairs listed here differ clearly with typical vision but fall below a CIEDE2000 difference of 10 under the simulation."
            ]
          }
        >
          {warnings.length === 0 ? (
            <li className="px-4 py-3">
              <Text className="text-ios-body text-ios-green">
                {messages["Every pair of colors stays distinguishable under each simulation."]}
              </Text>
            </li>
          ) : (
            warnings.map(function renderWarning(warning: {
              readonly key: string;
              readonly type: string;
              readonly text: string;
            }) {
              return (
                <li
                  key={warning.key}
                  className="relative flex items-center justify-between gap-4 px-4 py-2.5 not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-4 not-last:after:h-px not-last:after:scale-y-50 not-last:after:bg-ios-separator"
                >
                  <Text as="span" className="text-ios-body text-ios-label">
                    {warning.type}
                  </Text>
                  <Text
                    as="span"
                    family="mono"
                    className="text-right text-ios-subheadline text-ios-orange"
                  >
                    {warning.text}
                  </Text>
                </li>
              );
            })
          )}
        </IosListSection>
      )}
    </>
  );
}
