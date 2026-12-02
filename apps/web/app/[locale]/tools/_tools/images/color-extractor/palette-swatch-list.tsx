"use client";

import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ColorExtractorMessageKey } from "./color-extractor-messages";
import type { PaletteColor } from "./extract-palette";

import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { getNumberFormat } from "../../../../../../lib/intl-cache";
import {
  formatHexColor,
  formatHslColor,
  formatRgbColor,
  type RgbColor,
} from "../generators-shared/color-math";

interface PaletteSwatchListProps {
  locale: string;
  messages: ToolMessages<ColorExtractorMessageKey>;
  palette: readonly PaletteColor[];
}

const colorNotations = ["hex", "rgb", "hsl"] as const;
type ColorNotation = (typeof colorNotations)[number];

const formatters: Readonly<Record<ColorNotation, (color: RgbColor) => string>> = {
  hex: formatHexColor,
  rgb: formatRgbColor,
  hsl: formatHslColor,
};

/** The palette as a proportional bar and a list of swatches with their values and shares. */
export function PaletteSwatchList({ locale, messages, palette }: PaletteSwatchListProps) {
  const [notation, setNotation] = useState<ColorNotation>("hex");
  const percentFormat = getNumberFormat(locale, { style: "percent", maximumFractionDigits: 1 });

  return (
    <section className="flex flex-col gap-3" aria-label={messages.Palette} aria-live="polite">
      <div className="flex items-center justify-between gap-3 px-5">
        <Text as="h2" className="text-ios-subheadline font-semibold text-ios-secondary-label">
          {messages.Palette}
        </Text>
        <IosSegmentedControl
          className="w-44"
          label={messages["Color Format"]}
          value={notation}
          options={colorNotations.map(function createOption(value) {
            return { value, label: value.toUpperCase() };
          })}
          onChange={setNotation}
        />
      </div>
      {palette.length === 0 ? (
        <Text className="px-5 text-ios-footnote text-ios-secondary-label">
          {messages["Processing…"]}
        </Text>
      ) : (
        <>
          <div
            aria-hidden="true"
            className="flex h-10 overflow-hidden rounded-ios-lg shadow-ios-raised"
          >
            {palette.map(function renderSegment(entry) {
              const hex = formatHexColor(entry.color);
              return <span key={hex} style={{ backgroundColor: hex, flexGrow: entry.share }} />;
            })}
          </div>
          <ul className="m-0 list-none overflow-hidden rounded-ios-xl bg-ios-grouped-cell p-0">
            {palette.map(function renderSwatch(entry) {
              const hex = formatHexColor(entry.color);
              const value = formatters[notation](entry.color);
              return (
                <li
                  key={hex}
                  className="relative flex min-h-14 items-center gap-3 px-4 py-2 not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-16 not-last:after:h-px not-last:after:scale-y-50 not-last:after:bg-ios-separator"
                >
                  <span
                    aria-hidden="true"
                    className="size-9 shrink-0 rounded-ios-sm ring-1 ring-ios-separator ring-inset"
                    style={{ backgroundColor: hex }}
                  />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <Text
                      as="span"
                      family="mono"
                      className="truncate text-ios-subheadline text-ios-label"
                    >
                      {value}
                    </Text>
                    <Text
                      as="span"
                      className="text-ios-footnote text-ios-secondary-label tabular-nums"
                    >
                      {formatMessage(messages["{percent} of the image"], {
                        percent: percentFormat.format(entry.share),
                      })}
                    </Text>
                  </span>
                  <ToolCopyButton
                    label={messages.Copy}
                    copiedLabel={messages.Copied}
                    value={value}
                  />
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
