"use client";

import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { getDisplayNames } from "../../../../../../lib/intl-cache";
import { currencyCodes } from "./calculator-format";

interface CurrencySelectRowProps {
  label: string;
  locale: string;
  onChange: (currency: string) => void;
  value: string;
}

/** A picker of currencies whose names come from the browser in the UI language. */
export function CurrencySelectRow({ label, locale, onChange, value }: CurrencySelectRowProps) {
  const currencyNames = getDisplayNames(locale, { type: "currency" });

  return (
    <ToolSelectRow
      label={label}
      value={value}
      options={currencyCodes.map(function createOption(code) {
        return { value: code as string, label: `${currencyNames.of(code) ?? code} (${code})` };
      })}
      onChange={onChange}
    />
  );
}
