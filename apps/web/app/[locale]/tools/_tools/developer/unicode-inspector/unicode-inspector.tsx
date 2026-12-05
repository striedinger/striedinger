"use client";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { UnicodeInspectorMessageKey } from "./unicode-inspector-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { ToolCopyValueRow } from "../../../../../../components/tools/tool-copy-value-row";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { getNumberFormat } from "../../../../../../lib/intl-cache";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import { CodePointDetails } from "./code-point-details";
import { countText, inspectText, normalizationForms } from "./unicode-info";
import { warningFlags } from "./unicode-labels";

interface UnicodeInspectorProps {
  locale: string;
  messages: ToolMessages<UnicodeInspectorMessageKey>;
}

const maximumCodePoints = 1_000;

function displayGlyph(text: string) {
  return /^[\p{Cc}\p{Cf}\p{Z}\p{M}]/u.test(text) ? `◌${text.trim() ? text : ""}` : text;
}

export function UnicodeInspector({ locale, messages }: UnicodeInspectorProps) {
  const [input, setInput] = useState("Café ﬁ 👩🏽‍💻 Ａ​");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const text = useDebouncedValue(input, 150);
  const counts = countText(text);
  const { graphemes, truncated } = inspectText(text, maximumCodePoints);
  const selected = graphemes[Math.min(selectedIndex, graphemes.length - 1)];
  const numberFormat = getNumberFormat(locale, {});

  return (
    <>
      <ToolTextPane
        heading={messages.Input}
        value={input}
        size="sm"
        placeholder={messages["Type or paste text to inspect"]}
        onChange={setInput}
        footer={messages["Everything runs on this device. Nothing is uploaded."]}
      />
      <IosListSection className="px-0" header={messages.Length}>
        <IosValueRow label={messages.Graphemes} value={numberFormat.format(counts.graphemes)} />
        <IosValueRow
          label={messages["Code points"]}
          value={numberFormat.format(counts.codePoints)}
        />
        <IosValueRow
          label={messages["UTF-16 code units"]}
          value={numberFormat.format(counts.utf16Units)}
        />
        <IosValueRow
          label={messages["UTF-8 bytes"]}
          value={numberFormat.format(counts.utf8Bytes)}
        />
      </IosListSection>
      <IosListSection className="px-0" header={messages.Normalization}>
        {normalizationForms.map(function renderForm(form) {
          const normalized = text.normalize(form);
          const length = Array.from(normalized).length;
          return (
            <ToolCopyValueRow
              key={form}
              label={`${form} · ${formatMessage(messages["{count} code points"], { count: numberFormat.format(length) })} · ${
                normalized === text
                  ? messages["Same as the input"]
                  : messages["Differs from the input"]
              }`}
              value={normalized}
              copyLabel={messages.Copy}
              copiedLabel={messages.Copied}
            />
          );
        })}
      </IosListSection>
      {graphemes.length > 0 ? (
        <section aria-label={messages.Characters} className="flex flex-col gap-2">
          <Text
            as="h2"
            className="px-5 text-ios-subheadline font-semibold text-ios-secondary-label"
          >
            {messages.Characters}
          </Text>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(4.5rem,1fr))] gap-2">
            {graphemes.map(function renderGrapheme(grapheme, index) {
              const isSelected = grapheme === selected;
              const hasWarning = grapheme.codePoints.some(function needsAttention(info) {
                return (
                  info.confusableWith !== null ||
                  info.flags.some(function isWarning(flag) {
                    return warningFlags.has(flag);
                  })
                );
              });
              return (
                <button
                  // oxlint-disable-next-line react/no-array-index-key -- Graphemes repeat, so their position is their identity.
                  key={index}
                  type="button"
                  aria-pressed={isSelected}
                  aria-label={grapheme.codePoints
                    .map(function readNotation(info) {
                      return info.notation;
                    })
                    .join(" ")}
                  className={cn(
                    "flex h-18 flex-col items-center justify-center gap-0.5 rounded-ios-lg bg-ios-grouped-cell px-1 outline-none select-none focus-visible:ring-2 focus-visible:ring-ios-tint/50",
                    isSelected && "ring-2 ring-ios-tint",
                    hasWarning && !isSelected && "ring-2 ring-ios-orange",
                  )}
                  onClick={function selectGrapheme() {
                    setSelectedIndex(index);
                  }}
                >
                  <span aria-hidden="true" className="text-ios-title2 leading-none text-ios-label">
                    {displayGlyph(grapheme.text)}
                  </span>
                  <span
                    aria-hidden="true"
                    className="max-w-full truncate font-mono text-ios-caption2 text-ios-secondary-label"
                  >
                    {grapheme.codePoints[0]?.notation}
                    {grapheme.codePoints.length > 1 ? ` +${grapheme.codePoints.length - 1}` : ""}
                  </span>
                </button>
              );
            })}
          </div>
          <Text className="px-5 text-ios-footnote text-ios-secondary-label">
            {truncated
              ? formatMessage(messages["Showing the first {count} code points."], {
                  count: numberFormat.format(maximumCodePoints),
                })
              : messages["Tap a character to see its details."]}
          </Text>
        </section>
      ) : null}
      {selected
        ? selected.codePoints.map(function renderCodePoint(info, index) {
            return (
              <CodePointDetails
                // oxlint-disable-next-line react/no-array-index-key -- A grapheme can repeat a code point, so position identifies it.
                key={`${selectedIndex}-${index}`}
                info={info}
                locale={locale}
                messages={messages}
              />
            );
          })
        : null}
    </>
  );
}
