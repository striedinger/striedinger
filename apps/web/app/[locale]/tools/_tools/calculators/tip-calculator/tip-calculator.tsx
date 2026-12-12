"use client";
import type * as React from "react";

import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { TipCalculatorMessageKey } from "./tip-calculator-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { formatPercent, getCurrencySymbol, getDefaultCurrency } from "../shared/calculator-format";
import { CurrencySelectRow } from "../shared/currency-select-row";
import { finiteOrZero } from "../shared/finite-or-zero";
import { EvenSplitPanel } from "./even-split-panel";
import { ItemSplitPanel } from "./item-split-panel";

interface TipCalculatorProps {
  readonly locale: string;
  readonly messages: ToolMessages<TipCalculatorMessageKey>;
}

type SplitMode = "even" | "items";

const tipPresets = [10, 15, 18, 20, 25] as const;

export function TipCalculator({ locale, messages }: TipCalculatorProps): React.JSX.Element {
  const [mode, setMode] = useState<SplitMode>("even");
  const [currency, setCurrency] = useState(getDefaultCurrency(locale));
  const [bill, setBill] = useState(120);
  const [shared, setShared] = useState(20);
  const [tax, setTax] = useState(0);
  const [tipPercent, setTipPercent] = useState(18);
  const [tipOnPreTax, setTipOnPreTax] = useState(true);
  const currencySymbol = getCurrencySymbol(locale, currency);
  const tipSettings = {
    tax: finiteOrZero(tax),
    tipPercent: finiteOrZero(tipPercent),
    tipOnPreTax: tax > 0 && tipOnPreTax,
  };

  return (
    <>
      <IosSegmentedControl
        label={messages.Split}
        value={mode}
        options={[
          { value: "even", label: messages["Split evenly"] },
          { value: "items", label: messages["Split by items"] },
        ]}
        onChange={setMode}
      />
      <IosListSection
        className="px-0"
        footer={
          messages["Tax is added to the bill. Leave it at 0 if the bill already includes it."]
        }
      >
        <CurrencySelectRow
          label={messages.Currency}
          locale={locale}
          value={currency}
          onChange={setCurrency}
        />
        {mode === "even" ? (
          <ToolNumberRow
            label={messages.Bill}
            value={bill}
            min={0}
            unit={currencySymbol}
            onChange={setBill}
          />
        ) : (
          <ToolNumberRow
            label={messages["Shared items"]}
            value={shared}
            min={0}
            unit={currencySymbol}
            onChange={setShared}
          />
        )}
        <ToolNumberRow
          label={messages.Tax}
          value={tax}
          min={0}
          unit={currencySymbol}
          onChange={setTax}
        />
      </IosListSection>
      <div className="flex flex-col gap-3">
        <fieldset aria-label={messages.Tip} className="grid grid-cols-5 gap-2">
          {tipPresets.map(function renderPreset(preset) {
            return (
              <button
                key={preset}
                type="button"
                aria-pressed={preset === tipPercent}
                className={cn(
                  iosChipButtonClassName,
                  "justify-center px-0",
                  preset === tipPercent && "bg-ios-tint text-white",
                )}
                onClick={function selectPreset() {
                  setTipPercent(preset);
                }}
              >
                {formatPercent(locale, preset)}
              </button>
            );
          })}
        </fieldset>
        <IosListSection className="px-0">
          <ToolNumberRow
            label={messages["Tip percentage"]}
            value={tipPercent}
            min={0}
            unit="%"
            onChange={setTipPercent}
          />
          {tax > 0 ? (
            <IosSwitchRow
              label={messages["Tip on the amount before tax"]}
              checked={tipOnPreTax}
              onCheckedChange={setTipOnPreTax}
            />
          ) : null}
        </IosListSection>
      </div>
      {mode === "even" ? (
        <EvenSplitPanel
          locale={locale}
          currency={currency}
          messages={messages}
          bill={finiteOrZero(bill)}
          {...tipSettings}
        />
      ) : (
        <ItemSplitPanel
          locale={locale}
          currency={currency}
          messages={messages}
          shared={finiteOrZero(shared)}
          {...tipSettings}
        />
      )}
    </>
  );
}
