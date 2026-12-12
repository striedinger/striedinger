"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { NumberConverterMessageKey } from "./number-converter-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { ResultHero } from "../shared/result-hero";
import { fromRoman, toRoman } from "./roman-numerals";

interface RomanNumeralsPanelProps {
  readonly messages: ToolMessages<NumberConverterMessageKey>;
}

export function RomanNumeralsPanel({ messages }: RomanNumeralsPanelProps): React.JSX.Element {
  const [value, setValue] = useState(2026);
  const [numeral, setNumeral] = useState("MCMXCIV");
  const roman = toRoman(value);
  const parsed = fromRoman(numeral);

  return (
    <>
      <IosListSection
        className="px-0"
        header={messages["Number to Roman numerals"]}
        footer={
          messages[
            "Numbers from 4,000 use a vinculum: a bar over a numeral multiplies it by 1,000."
          ]
        }
      >
        <ToolNumberRow label={messages.Number} value={value} min={1} step={1} onChange={setValue} />
      </IosListSection>
      <ResultHero
        label={messages["Roman numeral"]}
        value={roman ?? messages["Enter a whole number from 1 to 3,999,999."]}
        isError={roman === null}
      />
      <IosListSection className="px-0" header={messages["Roman numerals to number"]}>
        <ToolTextInputRow
          label={messages["Roman numeral"]}
          value={numeral}
          monospace
          onChange={setNumeral}
        />
      </IosListSection>
      <ResultHero
        label={messages.Number}
        value={
          parsed === null
            ? messages["Enter a valid Roman numeral from I to MMMCMXCIX."]
            : String(parsed)
        }
        isError={parsed === null}
      />
    </>
  );
}
