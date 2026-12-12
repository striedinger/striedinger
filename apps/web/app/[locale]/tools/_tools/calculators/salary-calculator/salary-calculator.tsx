"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { SalaryCalculatorMessageKey } from "./salary-calculator-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { getDefaultCurrency } from "../shared/calculator-format";
import { CurrencySelectRow } from "../shared/currency-select-row";
import { FreelanceRatePanel } from "./freelance-rate-panel";
import { PayConversionPanel } from "./pay-conversion-panel";

interface SalaryCalculatorProps {
  readonly locale: string;
  readonly messages: ToolMessages<SalaryCalculatorMessageKey>;
}

type SalaryMode = "convert" | "freelance";

export function SalaryCalculator({ locale, messages }: SalaryCalculatorProps): React.JSX.Element {
  const [mode, setMode] = useState<SalaryMode>("convert");
  const [currency, setCurrency] = useState(getDefaultCurrency(locale));
  const panelProps = { locale, currency, messages };

  return (
    <>
      <IosSegmentedControl
        label={messages.Calculator}
        value={mode}
        options={[
          { value: "convert", label: messages["Convert pay"] },
          { value: "freelance", label: messages["Freelance rate"] },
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
      {mode === "convert" ? (
        <PayConversionPanel {...panelProps} />
      ) : (
        <FreelanceRatePanel {...panelProps} />
      )}
    </>
  );
}
