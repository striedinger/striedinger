"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { NumberConverterMessageKey } from "./number-converter-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { getDefaultCurrency } from "../shared/calculator-format";
import { CurrencySelectRow } from "../shared/currency-select-row";
import {
  amountToChequeWords,
  numberToWords,
  wordsLanguages,
  type NumberWordsResult,
  type WordsLanguage,
} from "./number-words";
import { RomanNumeralsPanel } from "./roman-numerals-panel";

interface NumberConverterProps {
  readonly locale: string;
  readonly messages: ToolMessages<NumberConverterMessageKey>;
}

type ConverterMode = "words" | "cheque" | "roman";

const languageNames: Readonly<Record<WordsLanguage, string>> = {
  en: "English",
  es: "Español",
  de: "Deutsch",
  it: "Italiano",
  fr: "Français",
  pt: "Português",
  zh: "中文",
  ja: "日本語",
};

const errorKeys = {
  invalid: "Enter a number such as 1234.56, with a point for decimals.",
  "too-large": "Numbers up to 999 trillion are supported.",
  "ordinal-unsupported": "Ordinals need a positive whole number, up to 999,999 in some languages.",
} as const satisfies Record<string, NumberConverterMessageKey>;

function isWordsLanguage(locale: string): locale is WordsLanguage {
  return (wordsLanguages as readonly string[]).includes(locale);
}

export function NumberConverter({ locale, messages }: NumberConverterProps): React.JSX.Element {
  const [mode, setMode] = useState<ConverterMode>("words");
  const [language, setLanguage] = useState<WordsLanguage>(isWordsLanguage(locale) ? locale : "en");
  const [numberText, setNumberText] = useState("1234.56");
  const [isOrdinal, setIsOrdinal] = useState(false);
  const [currency, setCurrency] = useState(getDefaultCurrency(locale));

  const result: NumberWordsResult =
    mode === "cheque"
      ? amountToChequeWords(numberText, language, currency)
      : numberToWords(numberText, language, isOrdinal);
  const output = result.ok ? result.words : "";

  const languageRow = (
    <ToolSelectRow
      label={messages.Language}
      value={language}
      options={wordsLanguages.map(function createOption(value) {
        return { value, label: languageNames[value] };
      })}
      onChange={setLanguage}
    />
  );

  return (
    <>
      <IosSegmentedControl
        label={messages.Converter}
        value={mode}
        options={[
          { value: "words", label: messages.Words },
          { value: "cheque", label: messages.Cheque },
          { value: "roman", label: messages["Roman numerals"] },
        ]}
        onChange={setMode}
      />
      {mode === "roman" ? (
        <RomanNumeralsPanel messages={messages} />
      ) : (
        <>
          <IosListSection
            className="px-0"
            footer={
              mode === "cheque"
                ? messages[
                    "Cheques write cents as a fraction of 100. Chinese yuan use financial numerals and Japanese yen the formal style."
                  ]
                : undefined
            }
          >
            <ToolTextInputRow
              label={mode === "cheque" ? messages.Amount : messages.Number}
              value={numberText}
              monospace
              onChange={setNumberText}
            />
            {languageRow}
            {mode === "cheque" ? (
              <CurrencySelectRow
                label={messages.Currency}
                locale={locale}
                value={currency}
                onChange={setCurrency}
              />
            ) : (
              <IosSwitchRow
                label={messages.Ordinal}
                checked={isOrdinal}
                onCheckedChange={setIsOrdinal}
              />
            )}
          </IosListSection>
          <ToolTextPane
            heading={messages["In words"]}
            value={output}
            size="sm"
            invalid={!result.ok}
            action={
              <ToolCopyButton label={messages.Copy} copiedLabel={messages.Copied} value={output} />
            }
            footer={result.ok ? undefined : messages[errorKeys[result.error]]}
          />
        </>
      )}
    </>
  );
}
