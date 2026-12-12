"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { InvestmentCalculatorMessageKey } from "./investment-calculator-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { getDefaultCurrency } from "../shared/calculator-format";
import { CurrencySelectRow } from "../shared/currency-select-row";
import { CagrPanel } from "./cagr-panel";
import { CompoundInterestPanel } from "./compound-interest-panel";
import { InflationPanel } from "./inflation-panel";
import { RoiPanel } from "./roi-panel";
import { RuleOf72Panel } from "./rule-of-72-panel";
import { SavingsGoalPanel } from "./savings-goal-panel";
import { SimpleInterestPanel } from "./simple-interest-panel";
import { SipPanel } from "./sip-panel";

interface InvestmentCalculatorProps {
  readonly locale: string;
  readonly messages: ToolMessages<InvestmentCalculatorMessageKey>;
}

const investmentModes = [
  "compound",
  "simple",
  "sip",
  "goal",
  "rule-of-72",
  "cagr",
  "roi",
  "inflation",
] as const;

type InvestmentMode = (typeof investmentModes)[number];

const modeLabelKeys = {
  compound: "Compound interest",
  simple: "Simple interest",
  sip: "SIP",
  goal: "Savings goal",
  "rule-of-72": "Rule of 72",
  cagr: "CAGR",
  roi: "Return on investment",
  inflation: "Inflation",
} as const satisfies Record<InvestmentMode, InvestmentCalculatorMessageKey>;

export function InvestmentCalculator({
  locale,
  messages,
}: InvestmentCalculatorProps): React.JSX.Element {
  const [mode, setMode] = useState<InvestmentMode>("compound");
  const [currency, setCurrency] = useState(getDefaultCurrency(locale));
  const panelProps = { locale, currency, messages };

  return (
    <>
      <IosListSection className="px-0">
        <ToolSelectRow
          label={messages.Calculator}
          value={mode}
          options={investmentModes.map(function createOption(value) {
            return { value, label: messages[modeLabelKeys[value]] };
          })}
          onChange={setMode}
        />
        {mode === "rule-of-72" ? null : (
          <CurrencySelectRow
            label={messages.Currency}
            locale={locale}
            value={currency}
            onChange={setCurrency}
          />
        )}
      </IosListSection>
      {mode === "compound" ? <CompoundInterestPanel {...panelProps} /> : null}
      {mode === "simple" ? <SimpleInterestPanel {...panelProps} /> : null}
      {mode === "sip" ? <SipPanel {...panelProps} /> : null}
      {mode === "goal" ? <SavingsGoalPanel {...panelProps} /> : null}
      {mode === "rule-of-72" ? <RuleOf72Panel {...panelProps} /> : null}
      {mode === "cagr" ? <CagrPanel {...panelProps} /> : null}
      {mode === "roi" ? <RoiPanel {...panelProps} /> : null}
      {mode === "inflation" ? <InflationPanel {...panelProps} /> : null}
    </>
  );
}
