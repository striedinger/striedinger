"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { TipCalculatorMessageKey } from "./tip-calculator-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolCopyValueRow } from "../../../../../../components/tools/tool-copy-value-row";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { formatCurrency, formatPercent } from "../shared/calculator-format";
import { ResultHero } from "../shared/result-hero";
import { splitEvenly, type TipRounding } from "./tip";

interface EvenSplitPanelProps {
  readonly bill: number;
  readonly currency: string;
  readonly locale: string;
  readonly messages: ToolMessages<TipCalculatorMessageKey>;
  readonly tax: number;
  readonly tipOnPreTax: boolean;
  readonly tipPercent: number;
}

export function EvenSplitPanel({
  bill,
  currency,
  locale,
  messages,
  tax,
  tipOnPreTax,
  tipPercent,
}: EvenSplitPanelProps): React.JSX.Element {
  const [people, setPeople] = useState(2);
  const [rounding, setRounding] = useState<TipRounding>("none");
  const result = splitEvenly({
    bill,
    tax,
    tipPercent,
    tipOnPreTax,
    people: Number.isFinite(people) ? people : 1,
    rounding,
  });

  function money(value: number) {
    return formatCurrency(locale, currency, value);
  }

  const rows = [
    [messages.Tip, money(result.tip)],
    [messages.Total, money(result.total)],
    [messages["Tip per person"], money(result.tipPerPerson)],
    [messages["Effective tip"], formatPercent(locale, result.effectiveTipPercent)],
  ] as const;

  return (
    <>
      <IosListSection
        className="px-0"
        footer={
          rounding === "none"
            ? undefined
            : messages["Rounding up adjusts the tip so everyone pays a whole amount."]
        }
      >
        <ToolNumberRow
          label={messages.People}
          value={people}
          min={1}
          step={1}
          onChange={setPeople}
        />
        <ToolSelectRow
          label={messages.Rounding}
          value={rounding}
          options={[
            { value: "none", label: messages["Don't round"] },
            { value: "per-person", label: messages["Round up per person"] },
            { value: "total", label: messages["Round up the total"] },
          ]}
          onChange={setRounding}
        />
      </IosListSection>
      <ResultHero label={messages["Per person"]} value={money(result.perPerson)} />
      <IosListSection className="px-0">
        {rows.map(function renderRow([label, value]) {
          return (
            <ToolCopyValueRow
              key={label}
              label={label}
              value={value}
              copyLabel={messages.Copy}
              copiedLabel={messages.Copied}
            />
          );
        })}
      </IosListSection>
    </>
  );
}
