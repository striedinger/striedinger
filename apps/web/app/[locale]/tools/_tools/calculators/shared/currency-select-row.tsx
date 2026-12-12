"use client";
import type * as React from "react";

import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { getDisplayNames } from "../../../../../../lib/intl-cache";
import { currencyCodes } from "./calculator-format";

interface CurrencySelectRowProps {
  readonly label: string;
  readonly locale: string;
  readonly onChange: (currency: string) => void;
  readonly value: string;
}

export function CurrencySelectRow({
  label,
  locale,
  onChange,
  value,
}: CurrencySelectRowProps): React.JSX.Element {
  const currencyNames = getDisplayNames(locale, { type: "currency" });

  return (
    <ToolSelectRow
      label={label}
      value={value}
      options={currencyCodes.map(function createOption(code) {
        return { value: code, label: `${currencyNames.of(code) ?? code} (${code})` };
      })}
      onChange={onChange}
    />
  );
}
