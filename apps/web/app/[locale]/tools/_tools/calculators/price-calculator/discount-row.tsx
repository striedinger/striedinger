"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";

import type { DiscountKind } from "./pricing";

import { toolRowClassName } from "../../../../../../components/tools/tool-row-styles";
import { InlineNumberInput } from "../shared/inline-number-input";
import { RemoveButton } from "../shared/remove-button";

interface DiscountRowProps {
  readonly amountLabel: string;
  readonly currencySymbol: string;
  readonly kind: DiscountKind;
  readonly label: string;
  readonly onChange: (kind: DiscountKind, value: number) => void;
  readonly onRemove?: (() => void) | undefined;
  readonly percentLabel: string;
  readonly removeLabel: string;
  readonly value: number;
}

export function DiscountRow({
  amountLabel,
  currencySymbol,
  kind,
  label,
  onChange,
  onRemove,
  percentLabel,
  removeLabel,
  value,
}: DiscountRowProps): React.JSX.Element {
  return (
    <li className={toolRowClassName}>
      <Text as="span" className="shrink-0 text-ios-body text-ios-label">
        {label}
      </Text>
      <span className="flex min-w-0 flex-1 items-center justify-end gap-2">
        <InlineNumberInput
          label={label}
          min={0}
          value={value}
          onChange={function updateValue(nextValue) {
            onChange(kind, nextValue);
          }}
        />
        <select
          aria-label={`${percentLabel} / ${amountLabel}`}
          value={kind}
          className="cursor-pointer rounded-ios-sm bg-ios-tertiary-fill px-2 py-1 text-ios-subheadline text-ios-label outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/50"
          onChange={function updateKind(event: {
            readonly currentTarget: { readonly value: string };
          }) {
            onChange(event.currentTarget.value === "amount" ? "amount" : "percent", value);
          }}
        >
          <option value="percent">%</option>
          <option value="amount">{currencySymbol}</option>
        </select>
        {onRemove ? <RemoveButton label={removeLabel} onClick={onRemove} /> : null}
      </span>
    </li>
  );
}
