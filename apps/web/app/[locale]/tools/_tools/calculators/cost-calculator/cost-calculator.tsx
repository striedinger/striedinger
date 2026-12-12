"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { CostCalculatorMessageKey } from "./cost-calculator-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { getDefaultCurrency } from "../shared/calculator-format";
import { CurrencySelectRow } from "../shared/currency-select-row";
import { ElectricityPanel } from "./electricity-panel";
import { FuelPanel } from "./fuel-panel";

interface CostCalculatorProps {
  readonly locale: string;
  readonly messages: ToolMessages<CostCalculatorMessageKey>;
}

type CostMode = "fuel" | "electricity";

export function CostCalculator({ locale, messages }: CostCalculatorProps): React.JSX.Element {
  const [mode, setMode] = useState<CostMode>("fuel");
  const [currency, setCurrency] = useState(getDefaultCurrency(locale));
  const panelProps = { locale, currency, messages };

  return (
    <>
      <IosSegmentedControl
        label={messages.Calculator}
        value={mode}
        options={[
          { value: "fuel", label: messages.Fuel },
          { value: "electricity", label: messages.Electricity },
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
      {mode === "fuel" ? <FuelPanel {...panelProps} /> : <ElectricityPanel {...panelProps} />}
    </>
  );
}
