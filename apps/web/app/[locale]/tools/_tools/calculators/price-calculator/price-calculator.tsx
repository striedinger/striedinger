"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { PriceCalculatorMessageKey } from "./price-calculator-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { getDefaultCurrency } from "../shared/calculator-format";
import { CurrencySelectRow } from "../shared/currency-select-row";
import { DiscountPanel } from "./discount-panel";
import { TaxPanel } from "./tax-panel";
import { UnitPricePanel } from "./unit-price-panel";

interface PriceCalculatorProps {
  readonly locale: string;
  readonly messages: ToolMessages<PriceCalculatorMessageKey>;
}

type PriceMode = "discount" | "tax" | "unit-price";

export function PriceCalculator({ locale, messages }: PriceCalculatorProps): React.JSX.Element {
  const [mode, setMode] = useState<PriceMode>("discount");
  const [currency, setCurrency] = useState(getDefaultCurrency(locale));

  return (
    <>
      <IosSegmentedControl
        label={messages.Calculator}
        value={mode}
        options={[
          { value: "discount", label: messages.Discount },
          { value: "tax", label: messages.Tax },
          { value: "unit-price", label: messages["Unit price"] },
        ]}
        onChange={setMode}
      />
      <IosListSection className="px-0">
        <CurrencySelectRow
          label={messages.Currency}
          locale={locale}
          value={currency}
          onChange={setCurrency}
        />
      </IosListSection>
      <div hidden={mode !== "discount"} className="flex flex-col gap-6">
        <DiscountPanel locale={locale} currency={currency} messages={messages} />
      </div>
      <div hidden={mode !== "tax"} className="flex flex-col gap-6">
        <TaxPanel locale={locale} currency={currency} messages={messages} />
      </div>
      <div hidden={mode !== "unit-price"} className="flex flex-col gap-6">
        <UnitPricePanel locale={locale} currency={currency} messages={messages} />
      </div>
    </>
  );
}
