"use client";
import type * as React from "react";

import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { PriceCalculatorMessageKey } from "./price-calculator-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { ToolCopyValueRow } from "../../../../../../components/tools/tool-copy-value-row";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { formatCurrency, formatPercent, getCurrencySymbol } from "../shared/calculator-format";
import { ResultHero } from "../shared/result-hero";
import { calculateTax, type TaxDirection } from "./pricing";

interface TaxPanelProps {
  readonly currency: string;
  readonly locale: string;
  readonly messages: ToolMessages<PriceCalculatorMessageKey>;
}

const commonTaxRates = [5, 7, 10, 13, 16, 19, 20, 21, 22, 25] as const;

export function TaxPanel({ currency, locale, messages }: TaxPanelProps): React.JSX.Element {
  const [amount, setAmount] = useState(100);
  const [rate, setRate] = useState(20);
  const [direction, setDirection] = useState<TaxDirection>("add");
  const result = calculateTax(amount, rate, direction);
  const factor = `(1 + ${formatPercent(locale, rate)})`;

  function money(value: number) {
    return formatCurrency(locale, currency, value);
  }

  return (
    <>
      <IosSegmentedControl
        label={messages.Tax}
        value={direction}
        options={[
          { value: "add", label: messages["Add tax"] },
          { value: "remove", label: messages["Remove tax"] },
        ]}
        onChange={setDirection}
      />
      <IosListSection className="px-0">
        <ToolNumberRow
          label={direction === "add" ? messages["Net amount"] : messages["Gross amount"]}
          value={amount}
          min={0}
          unit={getCurrencySymbol(locale, currency)}
          onChange={setAmount}
        />
        <ToolNumberRow
          label={messages["Tax rate"]}
          value={rate}
          min={0}
          unit="%"
          onChange={setRate}
        />
      </IosListSection>
      <fieldset aria-label={messages["Common rates"]} className="flex flex-wrap gap-2">
        {commonTaxRates.map(function renderRate(presetRate) {
          return (
            <button
              key={presetRate}
              type="button"
              aria-pressed={presetRate === rate}
              className={cn(
                iosChipButtonClassName,
                presetRate === rate && "bg-ios-tint text-white",
              )}
              onClick={function selectRate() {
                setRate(presetRate);
              }}
            >
              {formatPercent(locale, presetRate)}
            </button>
          );
        })}
      </fieldset>
      <ResultHero
        label={direction === "add" ? messages["Gross amount"] : messages["Net amount"]}
        value={money(direction === "add" ? result.gross : result.net)}
        detail={
          direction === "add"
            ? `${money(amount)} × ${factor} = ${money(result.gross)}`
            : `${money(amount)} ÷ ${factor} = ${money(result.net)}`
        }
      />
      <IosListSection className="px-0">
        <ToolCopyValueRow
          label={messages["Net amount"]}
          value={money(result.net)}
          copyLabel={messages.Copy}
          copiedLabel={messages.Copied}
        />
        <ToolCopyValueRow
          label={messages.Tax}
          value={money(result.tax)}
          copyLabel={messages.Copy}
          copiedLabel={messages.Copied}
        />
        <ToolCopyValueRow
          label={messages["Gross amount"]}
          value={money(result.gross)}
          copyLabel={messages.Copy}
          copiedLabel={messages.Copied}
        />
      </IosListSection>
    </>
  );
}
