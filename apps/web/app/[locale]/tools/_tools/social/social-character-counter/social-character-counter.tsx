"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { SocialCharacterCounterMessageKey } from "./social-character-counter-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosGroupedPane } from "../../../../../../components/ios/ios-grouped-pane";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { getNumberFormat } from "../../../../../../lib/intl-cache";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import { measureSms } from "../shared/sms-segments";
import { countGraphemes, findLinks, measureText } from "../shared/text-length";
import { LimitRow } from "./limit-row";
import { estimatePixelWidth, findHashtags, findMentions, platformLimits } from "./platform-limits";

interface SocialCharacterCounterProps {
  readonly locale: string;
  readonly messages: ToolMessages<SocialCharacterCounterMessageKey>;
}

let wordSegmenter: Intl.Segmenter | null | undefined;

function countWords(text: string) {
  if (wordSegmenter === undefined) {
    wordSegmenter =
      typeof Intl.Segmenter === "function"
        ? new Intl.Segmenter(undefined, { granularity: "word" })
        : null;
  }
  if (!wordSegmenter) return text.split(/\s+/u).filter(Boolean).length;
  let count = 0;
  for (const segment of wordSegmenter.segment(text)) {
    if (segment.isWordLike === true) count += 1;
  }
  return count;
}

export function SocialCharacterCounter({
  locale,
  messages,
}: SocialCharacterCounterProps): React.JSX.Element {
  const [text, setText] = useState("");
  const [overflowPlatform, setOverflowPlatform] = useState("x");
  const measuredText = useDebouncedValue(text, 80).normalize("NFC");
  const numberFormat = getNumberFormat(locale, {});
  const hashtags = findHashtags(measuredText);
  const sms = measureSms(measuredText);
  const selectedLimit =
    platformLimits.find(function isSelected(entry) {
      return entry.id === overflowPlatform;
    }) ?? platformLimits[0];
  const overflow = selectedLimit
    ? measureText(measuredText, selectedLimit.method, selectedLimit.limit).overflowIndex
    : null;

  const statistics = [
    [messages.Characters, Array.from(measuredText).length],
    [messages["Visible Characters"], countGraphemes(measuredText)],
    [messages.Words, countWords(measuredText)],
    [messages.Lines, measuredText === "" ? 0 : measuredText.split("\n").length],
    [messages.Hashtags, hashtags.length],
    [messages.Mentions, findMentions(measuredText).length],
    [messages.Links, findLinks(measuredText).length],
  ] as const;

  return (
    <div className="flex flex-col gap-6">
      <ToolTextPane
        heading={messages.Text}
        value={text}
        size="lg"
        placeholder={messages["Type or paste your post"]}
        action={
          <button
            type="button"
            disabled={text === ""}
            className={iosChipButtonClassName}
            onClick={function clearText() {
              setText("");
            }}
          >
            {messages.Clear}
          </button>
        }
        footer={messages["Everything runs on this device. Nothing is uploaded."]}
        onChange={setText}
      />
      <IosListSection
        className="px-0"
        header={messages.Statistics}
        listClassName="grid grid-cols-2 sm:grid-cols-4"
      >
        {statistics.map(function renderStatistic([label, value]) {
          return (
            <li key={label} className="flex flex-col gap-0.5 px-4 py-3">
              <Text as="span" className="text-ios-footnote text-ios-secondary-label">
                {label}
              </Text>
              <Text
                as="span"
                aria-live="polite"
                className="text-ios-title3 font-semibold text-ios-label tabular-nums"
              >
                {numberFormat.format(value)}
              </Text>
            </li>
          );
        })}
      </IosListSection>
      <IosListSection
        className="px-0"
        header={messages.Limits}
        footer={messages["X counts links as 23 characters and most emoji and CJK characters as 2."]}
      >
        {platformLimits.map(function renderLimit(entry) {
          const { length } = measureText(measuredText, entry.method);
          const remaining = entry.limit - length;
          const details = [
            entry.hashtagLimit === undefined
              ? null
              : {
                  isOver: hashtags.length > entry.hashtagLimit,
                  text: formatMessage(messages["{count} of {limit} hashtags"], {
                    count: hashtags.length,
                    limit: entry.hashtagLimit,
                  }),
                },
            entry.pixelLimit === undefined
              ? null
              : (function describeWidth(pixelLimit: number) {
                  const width = estimatePixelWidth(
                    measuredText,
                    entry.field === "Title tag" ? 20 : 14,
                  );
                  return {
                    isOver: width > pixelLimit,
                    text: formatMessage(messages["About {width} of {limit} px"], {
                      width,
                      limit: pixelLimit,
                    }),
                  };
                })(entry.pixelLimit),
          ].filter(function isDetail(
            detail: { readonly isOver: boolean; readonly text: string } | null,
          ): detail is {
            readonly isOver: boolean;
            readonly text: string;
          } {
            return detail !== null;
          });
          return (
            <LimitRow
              key={entry.id}
              label={`${entry.platform} ${messages[entry.field]}`}
              length={length}
              limit={entry.limit}
              progressLabel={`${numberFormat.format(length)} / ${numberFormat.format(entry.limit)}`}
              remainingLabel={
                remaining >= 0
                  ? formatMessage(messages["{count} left"], {
                      count: numberFormat.format(remaining),
                    })
                  : formatMessage(messages["{count} over"], {
                      count: numberFormat.format(-remaining),
                    })
              }
              details={details}
            />
          );
        })}
      </IosListSection>
      <IosListSection
        className="px-0"
        header={messages["Text Message (SMS)"]}
        footer={
          messages[
            "Emoji and characters outside the GSM alphabet switch the message to UCS-2, which fits fewer characters."
          ]
        }
      >
        <IosValueRow label={messages.Encoding} value={sms.encoding} />
        <IosValueRow label={messages.Segments} value={numberFormat.format(sms.segments)} />
        <IosValueRow
          label={messages["Left in This Segment"]}
          value={numberFormat.format(sms.remaining)}
        />
        <IosValueRow
          label={messages.Characters}
          value={`${numberFormat.format(sms.units)} · ${formatMessage(
            messages["{count} characters per segment"],
            {
              count: sms.segments > 1 ? sms.partLimit : sms.singleLimit,
            },
          )}`}
        />
      </IosListSection>
      <IosGroupedPane
        heading={messages.Overflow}
        headingId="character-counter-overflow"
        footer={messages["Text past the limit is highlighted."]}
      >
        <div className="flex flex-col gap-0 overflow-hidden rounded-ios-xl bg-ios-grouped-cell">
          <ul className="m-0 list-none p-0">
            <ToolSelectRow
              label={messages["Show Overflow For"]}
              value={overflowPlatform}
              options={platformLimits.map(function toOption(entry) {
                return { value: entry.id, label: `${entry.platform} ${messages[entry.field]}` };
              })}
              onChange={setOverflowPlatform}
            />
          </ul>
          <p className="min-h-20 border-t border-ios-separator px-4 py-3 text-ios-body wrap-anywhere whitespace-pre-wrap text-ios-label">
            {overflow === null ? measuredText : measuredText.slice(0, overflow)}
            {overflow === null ? null : (
              <mark className="rounded-ios-xs bg-ios-red/20 text-ios-red">
                {measuredText.slice(overflow)}
              </mark>
            )}
          </p>
        </div>
      </IosGroupedPane>
    </div>
  );
}
