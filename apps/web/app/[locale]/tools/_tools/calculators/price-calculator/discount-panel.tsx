"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { PriceCalculatorMessageKey } from "./price-calculator-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolCopyValueRow } from "../../../../../../components/tools/tool-copy-value-row";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { formatCurrency, formatPercent, getCurrencySymbol } from "../shared/calculator-format";
import { ListActionRow } from "../shared/list-action-row";
import { nextItemId } from "../shared/list-items";
import { ResultHero } from "../shared/result-hero";
import { DiscountRow } from "./discount-row";
import { applyDiscounts, calculateTax, type DiscountKind } from "./pricing";

interface DiscountPanelProps {
  readonly currency: string;
  readonly locale: string;
  readonly messages: ToolMessages<PriceCalculatorMessageKey>;
}

interface DiscountItem {
  readonly id: number;
  readonly kind: DiscountKind;
  readonly value: number;
}

const maxDiscounts = 6;

export function DiscountPanel({
  currency,
  locale,
  messages,
}: DiscountPanelProps): React.JSX.Element {
  const [price, setPrice] = useState(100);
  const [discounts, setDiscounts] = useState<readonly DiscountItem[]>([
    { id: 1, kind: "percent", value: 20 },
  ]);
  const [includesTax, setIncludesTax] = useState(false);
  const [taxRate, setTaxRate] = useState(8);
  const result = applyDiscounts(price, discounts);
  const tax = calculateTax(result.finalPrice, includesTax ? taxRate : 0, "add");

  function money(value: number) {
    return formatCurrency(locale, currency, value);
  }

  return (
    <>
      <IosListSection
        className="px-0"
        footer={
          discounts.length > 1
            ? messages[
                "Discounts apply one after another, so 20% and then 10% off is 28% off, not 30%."
              ]
            : undefined
        }
      >
        <ToolNumberRow
          label={messages.Price}
          value={price}
          min={0}
          unit={getCurrencySymbol(locale, currency)}
          onChange={setPrice}
        />
        {discounts.map(function renderDiscount(discount, index) {
          return (
            <DiscountRow
              key={discount.id}
              label={formatMessage(messages["Discount {number}"], { number: index + 1 })}
              kind={discount.kind}
              value={discount.value}
              currencySymbol={getCurrencySymbol(locale, currency)}
              percentLabel={messages["Percent off"]}
              amountLabel={messages["Amount off"]}
              removeLabel={messages.Remove}
              onRemove={
                discounts.length > 1
                  ? function removeDiscount() {
                      setDiscounts(
                        discounts.filter(function keepOthers(item) {
                          return item.id !== discount.id;
                        }),
                      );
                    }
                  : undefined
              }
              onChange={function updateDiscount(kind, value) {
                setDiscounts(
                  discounts.map(function replaceDiscount(item) {
                    return item.id === discount.id ? { ...item, kind, value } : item;
                  }),
                );
              }}
            />
          );
        })}
        <ListActionRow
          label={messages["Add discount"]}
          disabled={discounts.length >= maxDiscounts}
          onClick={function addDiscount() {
            setDiscounts([...discounts, { id: nextItemId(discounts), kind: "percent", value: 10 }]);
          }}
        />
      </IosListSection>
      <IosListSection className="px-0">
        <IosSwitchRow
          label={messages["Add sales tax"]}
          checked={includesTax}
          onCheckedChange={setIncludesTax}
        />
        {includesTax ? (
          <ToolNumberRow
            label={messages["Tax rate"]}
            value={taxRate}
            min={0}
            unit="%"
            onChange={setTaxRate}
          />
        ) : null}
      </IosListSection>
      <ResultHero
        label={includesTax ? messages["Price with tax"] : messages["Final price"]}
        value={money(includesTax ? tax.gross : result.finalPrice)}
        detail={`${messages["You save"]}: ${money(result.savings)} (${formatPercent(locale, result.effectivePercent)})`}
      />
      <IosListSection className="px-0">
        <ToolCopyValueRow
          label={messages["Final price"]}
          value={money(result.finalPrice)}
          copyLabel={messages.Copy}
          copiedLabel={messages.Copied}
        />
        <ToolCopyValueRow
          label={messages["You save"]}
          value={money(result.savings)}
          copyLabel={messages.Copy}
          copiedLabel={messages.Copied}
        />
        <ToolCopyValueRow
          label={messages["Total discount"]}
          value={formatPercent(locale, result.effectivePercent)}
          copyLabel={messages.Copy}
          copiedLabel={messages.Copied}
        />
        {includesTax ? (
          <>
            <ToolCopyValueRow
              label={messages.Tax}
              value={money(tax.tax)}
              copyLabel={messages.Copy}
              copiedLabel={messages.Copied}
            />
            <ToolCopyValueRow
              label={messages["Price with tax"]}
              value={money(tax.gross)}
              copyLabel={messages.Copy}
              copiedLabel={messages.Copied}
            />
          </>
        ) : null}
      </IosListSection>
    </>
  );
}
