"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { PriceCalculatorMessageKey } from "./price-calculator-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ownKeys } from "../../../../../../lib/values";
import { formatCurrency, formatPercent, getCurrencySymbol } from "../shared/calculator-format";
import { CalculatorTable } from "../shared/calculator-table";
import { ListActionRow } from "../shared/list-action-row";
import { nextItemId } from "../shared/list-items";
import { comparisonUnits, compareUnitPrices, type ComparisonUnit } from "./pricing";
import { UnitPriceProductSection, type UnitPriceProductItem } from "./unit-price-product-section";

interface UnitPricePanelProps {
  readonly currency: string;
  readonly locale: string;
  readonly messages: ToolMessages<PriceCalculatorMessageKey>;
}

const comparisonUnitIds = ownKeys(comparisonUnits);
const maxProducts = 6;
const minProducts = 2;

export function UnitPricePanel({
  currency,
  locale,
  messages,
}: UnitPricePanelProps): React.JSX.Element {
  const [products, setProducts] = useState<readonly UnitPriceProductItem[]>([
    { id: 1, name: "", price: 3.5, quantity: 500, unit: "g" },
    { id: 2, name: "", price: 6, quantity: 1, unit: "kg" },
  ]);
  const [comparisonUnit, setComparisonUnit] = useState<ComparisonUnit>("kg");
  const { unitPrices, cheapestIndex } = compareUnitPrices(products, comparisonUnit);
  const cheapestPrice = unitPrices[cheapestIndex] ?? Number.NaN;
  const comparisonLabel = comparisonUnit === "pcs" ? messages.Piece : comparisonUnit;

  function productName(product: UnitPriceProductItem, index: number) {
    return (
      product.name.trim() || formatMessage(messages["Product {number}"], { number: index + 1 })
    );
  }

  const cheapestProduct = products[cheapestIndex];

  return (
    <>
      {products.map(function renderProduct(product, index) {
        return (
          <UnitPriceProductSection
            key={product.id}
            heading={formatMessage(messages["Product {number}"], { number: index + 1 })}
            product={product}
            currencySymbol={getCurrencySymbol(locale, currency)}
            messages={messages}
            onChange={function updateProduct(nextProduct) {
              setProducts(
                products.map(function replaceProduct(item) {
                  return item.id === nextProduct.id ? nextProduct : item;
                }),
              );
            }}
            onRemove={
              products.length > minProducts
                ? function removeProduct() {
                    setProducts(
                      products.filter(function keepOthers(item) {
                        return item.id !== product.id;
                      }),
                    );
                  }
                : undefined
            }
          />
        );
      })}
      <IosListSection className="px-0">
        <ListActionRow
          label={messages["Add product"]}
          disabled={products.length >= maxProducts}
          onClick={function addProduct() {
            setProducts([
              ...products,
              {
                id: nextItemId(products),
                name: "",
                price: Number.NaN,
                quantity: Number.NaN,
                unit: "g",
              },
            ]);
          }}
        />
        <ToolSelectRow
          label={messages["Compare per"]}
          value={comparisonUnit}
          options={comparisonUnitIds.map(function createOption(unit) {
            return { value: unit, label: unit === "pcs" ? messages.Piece : unit };
          })}
          onChange={setComparisonUnit}
        />
      </IosListSection>
      <CalculatorTable
        heading={messages["Unit price"]}
        columns={[
          messages.Name,
          formatMessage(messages["Price per {unit}"], { unit: comparisonLabel }),
          messages["More than the best"],
        ]}
        highlightedRow={cheapestIndex}
        rows={products.map(function describeProduct(product, index) {
          const unitPrice = unitPrices[index] ?? Number.NaN;
          if (!Number.isFinite(unitPrice)) {
            return [productName(product, index), messages["Not comparable"], "—"];
          }
          return [
            productName(product, index),
            formatCurrency(locale, currency, unitPrice),
            index === cheapestIndex
              ? messages["Best value"]
              : `+${formatPercent(locale, ((unitPrice - cheapestPrice) / cheapestPrice) * 100, 1)}`,
          ];
        })}
        footer={
          cheapestProduct
            ? formatMessage(messages["{product} is the best value."], {
                product: productName(cheapestProduct, cheapestIndex),
              })
            : messages["Enter a price and quantity for at least one product with a matching unit."]
        }
      />
    </>
  );
}
