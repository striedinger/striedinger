"use client";
import type * as React from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { PdfToTextMessageKey } from "./pdf-to-text-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { getNumberFormat } from "../../../../../../lib/intl-cache";
import { countWords, estimateReadingMinutes } from "./reconstruct-text";

interface PdfTextStatisticsProps {
  readonly locale: string;
  readonly messages: ToolMessages<PdfToTextMessageKey>;
  readonly pageTexts: readonly string[];
}

const maximumTableRows = 500;

function countCharacters(text: string) {
  let count = 0;
  for (const segment of new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text)) {
    if (segment.segment !== "\n") count += 1;
  }
  return count;
}

export function PdfTextStatistics({
  locale,
  messages,
  pageTexts,
}: PdfTextStatisticsProps): React.JSX.Element {
  const numberFormat = getNumberFormat(locale, {});
  const pages = pageTexts.map(function measurePage(text) {
    return {
      characters: countCharacters(text),
      charactersWithoutSpaces: countCharacters(text.replaceAll(/\s/gu, "")),
      words: countWords(text),
    };
  });
  const totals = pages.reduce(
    function addPage(
      total: {
        readonly characters: number;
        readonly charactersWithoutSpaces: number;
        readonly words: number;
      },
      page: {
        readonly characters: number;
        readonly charactersWithoutSpaces: number;
        readonly words: number;
      },
    ) {
      return {
        characters: total.characters + page.characters,
        charactersWithoutSpaces: total.charactersWithoutSpaces + page.charactersWithoutSpaces,
        words: total.words + page.words,
      };
    },
    { characters: 0, charactersWithoutSpaces: 0, words: 0 },
  );

  return (
    <>
      <IosListSection className="px-0" header={messages.Statistics}>
        <IosValueRow label={messages.Words} value={numberFormat.format(totals.words)} />
        <IosValueRow label={messages.Characters} value={numberFormat.format(totals.characters)} />
        <IosValueRow
          label={messages["Characters without spaces"]}
          value={numberFormat.format(totals.charactersWithoutSpaces)}
        />
        <IosValueRow
          label={messages["Reading time"]}
          value={formatMessage(messages["{count} min"], {
            count: numberFormat.format(estimateReadingMinutes(totals.words)),
          })}
        />
        <IosValueRow label={messages["Page count"]} value={numberFormat.format(pages.length)} />
      </IosListSection>
      {pages.length > 1 ? (
        <section
          aria-label={messages.Statistics}
          className="overflow-x-auto rounded-ios-xl bg-ios-grouped-cell"
        >
          <table className="w-full text-left text-ios-footnote tabular-nums">
            <thead className="text-ios-secondary-label">
              <tr>
                <th scope="col" className="px-4 py-2 font-semibold">
                  {messages.Page}
                </th>
                <th scope="col" className="px-4 py-2 text-right font-semibold">
                  {messages.Words}
                </th>
                <th scope="col" className="px-4 py-2 text-right font-semibold">
                  {messages.Characters}
                </th>
              </tr>
            </thead>
            <tbody className="text-ios-label">
              {pages.slice(0, maximumTableRows).map(function renderPage(
                page: {
                  readonly characters: number;
                  readonly charactersWithoutSpaces: number;
                  readonly words: number;
                },
                index,
              ) {
                const pageNumber = index + 1;
                return (
                  <tr key={pageNumber} className="border-t border-ios-separator">
                    <th scope="row" className="px-4 py-2 font-semibold">
                      {pageNumber}
                    </th>
                    <td className="px-4 py-2 text-right">{numberFormat.format(page.words)}</td>
                    <td className="px-4 py-2 text-right">{numberFormat.format(page.characters)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      ) : null}
    </>
  );
}
