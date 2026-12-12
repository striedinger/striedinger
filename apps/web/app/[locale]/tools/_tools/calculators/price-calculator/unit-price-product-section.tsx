"use client";
import type * as React from "react";

import { cn } from "@workspace/ui/lib/utils";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { PriceCalculatorMessageKey } from "./price-calculator-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { toolRowClassName } from "../../../../../../components/tools/tool-row-styles";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { ownKeys } from "../../../../../../lib/values";
import { RemoveButton } from "../shared/remove-button";
import { quantityUnits, type UnitPriceProduct } from "./pricing";

export interface UnitPriceProductItem extends UnitPriceProduct {
  readonly id: number;
  readonly name: string;
}

interface UnitPriceProductSectionProps {
  readonly currencySymbol: string;
  readonly heading: string;
  readonly messages: ToolMessages<PriceCalculatorMessageKey>;
  readonly onChange: (product: UnitPriceProductItem) => void;
  readonly onRemove?: (() => void) | undefined;
  readonly product: UnitPriceProductItem;
}

const quantityUnitIds = ownKeys(quantityUnits);

export function UnitPriceProductSection({
  currencySymbol,
  heading,
  messages,
  onChange,
  onRemove,
  product,
}: UnitPriceProductSectionProps): React.JSX.Element {
  return (
    <IosListSection className="px-0" header={heading}>
      <ToolTextInputRow
        label={messages.Name}
        value={product.name}
        placeholder={heading}
        onChange={function updateName(name) {
          onChange({ ...product, name });
        }}
      />
      <ToolNumberRow
        label={messages.Price}
        value={product.price}
        min={0}
        unit={currencySymbol}
        onChange={function updatePrice(price) {
          onChange({ ...product, price });
        }}
      />
      <ToolNumberRow
        label={messages.Quantity}
        value={product.quantity}
        min={0}
        onChange={function updateQuantity(quantity) {
          onChange({ ...product, quantity });
        }}
      />
      <ToolSelectRow
        label={messages.Unit}
        value={product.unit}
        options={quantityUnitIds.map(function createOption(unit) {
          return { value: unit, label: unit === "pcs" ? messages.Pieces : unit };
        })}
        onChange={function updateUnit(unit) {
          onChange({ ...product, unit });
        }}
      />
      {onRemove ? (
        <li className={cn(toolRowClassName, "justify-end")}>
          <RemoveButton label={`${messages.Remove} ${heading}`} onClick={onRemove} />
        </li>
      ) : null}
    </IosListSection>
  );
}
