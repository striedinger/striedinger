"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { WordCounterMessageKey } from "./word-counter-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { getNumberFormat } from "../../../../../../lib/intl-cache";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import { analyzeTextInsights, countTextStatistics } from "./analyze-text";
import { StatTile } from "./stat-tile";

interface WordCounterProps {
  readonly locale: string;
  readonly messages: ToolMessages<WordCounterMessageKey>;
}

const speakingWordsPerMinute = 130;
const maximumInputCharacters = 2_000_000;

function getReadingEaseLabel(score: number): WordCounterMessageKey {
  if (score >= 90) return "Very easy";
  if (score >= 80) return "Easy";
  if (score >= 70) return "Fairly easy";
  if (score >= 60) return "Standard";
  if (score >= 50) return "Fairly difficult";
  if (score >= 30) return "Difficult";
  return "Very difficult";
}

export function WordCounter({ locale, messages }: WordCounterProps): React.JSX.Element {
  const [text, setText] = useState("");
  const [wordsPerMinute, setWordsPerMinute] = useState(230);
  const statisticsText = useDebouncedValue(text, 120);
  const insightsText = useDebouncedValue(text, 450);
  const statistics = countTextStatistics(statisticsText, locale);
  const insights = analyzeTextInsights(insightsText, locale);
  const integer = getNumberFormat(locale, { maximumFractionDigits: 0 });
  const decimal = getNumberFormat(locale, { maximumFractionDigits: 1, minimumFractionDigits: 1 });
  const percent = getNumberFormat(locale, { maximumFractionDigits: 1, style: "percent" });

  function formatDuration(words: number, perMinute: number) {
    const seconds = Math.round((words / perMinute) * 60);
    if (seconds < 60) {
      return getNumberFormat(locale, {
        style: "unit",
        unit: "second",
        unitDisplay: "short",
      }).format(seconds);
    }
    return getNumberFormat(locale, {
      maximumFractionDigits: 0,
      style: "unit",
      unit: "minute",
      unitDisplay: "short",
    }).format(Math.round(seconds / 60));
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2 lg:gap-5">
      <div className="flex min-w-0 flex-col gap-6">
        <ToolTextPane
          heading={messages.Text}
          value={text}
          size="lg"
          maxLength={maximumInputCharacters}
          placeholder={messages["Type or paste text to analyze"]}
          onChange={setText}
          footer={
            <Text className="text-ios-footnote text-ios-secondary-label">
              {messages["Everything runs on this device. Nothing is uploaded."]}
            </Text>
          }
          action={
            <button
              type="button"
              className={iosChipButtonClassName}
              disabled={!text}
              onClick={function clearText() {
                setText("");
              }}
            >
              {messages.Clear}
            </button>
          }
        />
        <div aria-live="polite" className="grid grid-cols-2 gap-3">
          <StatTile label={messages.Words} value={integer.format(statistics.words)} />
          <StatTile label={messages.Characters} value={integer.format(statistics.characters)} />
          <StatTile label={messages.Sentences} value={integer.format(statistics.sentences)} />
          <StatTile
            label={messages["Reading time"]}
            value={formatDuration(statistics.words, wordsPerMinute)}
          />
        </div>
        <IosListSection className="px-0" header={messages.Details}>
          <IosValueRow
            label={messages["Characters without spaces"]}
            value={integer.format(statistics.charactersWithoutSpaces)}
          />
          <IosValueRow label={messages["Bytes (UTF-8)"]} value={integer.format(statistics.bytes)} />
          <IosValueRow label={messages.Paragraphs} value={integer.format(statistics.paragraphs)} />
          <IosValueRow label={messages.Lines} value={integer.format(statistics.lines)} />
          <IosValueRow
            label={messages["Blank lines"]}
            value={integer.format(statistics.blankLines)}
          />
          <IosValueRow
            label={messages["Longest line"]}
            value={formatMessage(messages["{count} characters"], {
              count: integer.format(statistics.longestLine),
            })}
          />
          <IosValueRow
            label={messages["Average word length"]}
            value={formatMessage(messages["{count} characters"], {
              count: decimal.format(statistics.averageWordLength),
            })}
          />
          <IosValueRow
            label={messages["Average sentence length"]}
            value={formatMessage(messages["{count} words"], {
              count: decimal.format(statistics.averageSentenceLength),
            })}
          />
          <IosValueRow
            label={messages["Speaking time"]}
            value={formatDuration(statistics.words, speakingWordsPerMinute)}
          />
          <ToolSliderRow
            label={messages["Reading speed"]}
            min={100}
            max={500}
            step={10}
            value={wordsPerMinute}
            formatValue={function formatSpeed(value) {
              return formatMessage(messages["{count} words per minute"], {
                count: integer.format(value),
              });
            }}
            onChange={setWordsPerMinute}
          />
        </IosListSection>
      </div>
      <div className="flex min-w-0 flex-col gap-6">
        <IosListSection
          className="px-0"
          header={messages.Readability}
          footer={
            messages[
              "Readability scores are designed for English and appear only for English text."
            ]
          }
        >
          <IosValueRow
            label={messages["Flesch reading ease"]}
            value={
              insights.readability
                ? `${decimal.format(insights.readability.readingEase)} · ${messages[getReadingEaseLabel(insights.readability.readingEase)]}`
                : "—"
            }
          />
          <IosValueRow
            label={messages["Flesch–Kincaid grade"]}
            value={
              insights.readability
                ? decimal.format(Math.max(0, insights.readability.gradeLevel))
                : "—"
            }
          />
        </IosListSection>
        <IosListSection
          className="px-0"
          header={messages["Top keywords"]}
          footer={messages["Common words such as “the” and “and” are left out."]}
        >
          {insights.keywords.length > 0 ? (
            insights.keywords.map(function renderKeyword(keyword) {
              return (
                <IosValueRow
                  key={keyword.word}
                  label={keyword.word}
                  value={`${integer.format(keyword.count)} · ${percent.format(keyword.density)}`}
                />
              );
            })
          ) : (
            <IosValueRow label="—" value="" />
          )}
        </IosListSection>
        <IosListSection className="px-0" header={messages["Doubled words"]}>
          {insights.doubledWords.length > 0 ? (
            insights.doubledWords.map(function renderDoubledWord(doubled) {
              return (
                <IosValueRow
                  key={doubled.index}
                  label={`${doubled.word} ${doubled.word}`}
                  value={formatMessage(messages["Line {line}"], {
                    line: integer.format(doubled.line),
                  })}
                />
              );
            })
          ) : (
            <IosValueRow label={messages["No doubled words"]} value="" />
          )}
        </IosListSection>
        <IosListSection className="px-0" header={messages["Repeated phrases"]}>
          {insights.repeatedPhrases.length > 0 ? (
            insights.repeatedPhrases.map(function renderPhrase(phrase) {
              return (
                <IosValueRow
                  key={phrase.phrase}
                  label={phrase.phrase}
                  value={formatMessage(messages["{count} times"], {
                    count: integer.format(phrase.count),
                  })}
                />
              );
            })
          ) : (
            <IosValueRow label={messages["No repeated phrases"]} value="" />
          )}
        </IosListSection>
      </div>
    </div>
  );
}
