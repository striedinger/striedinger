"use client";
import type * as React from "react";

import { ArrowUpDownIcon } from "@workspace/icons/arrow-up-down-icon";
import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { UnitConverterMessageKey } from "./unit-converter-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolCopyValueRow } from "../../../../../../components/tools/tool-copy-value-row";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { toolRowClassName } from "../../../../../../components/tools/tool-row-styles";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { formatPrecise } from "../shared/calculator-format";
import { ResultHero } from "../shared/result-hero";
import {
  convertUnit,
  findUnit,
  findUnitCategory,
  unitCategories,
  type UnitDefinition,
} from "./units";

interface UnitConverterProps {
  readonly locale: string;
  readonly messages: ToolMessages<UnitConverterMessageKey>;
}

const categoryNotes: Readonly<Record<string, UnitConverterMessageKey>> = {
  temperature: "Temperatures convert through Kelvin with offsets, not a single factor.",
  fuel: "Fuel economy units are inverse: more km/L or mpg means fewer L/100 km.",
  data: "kB, MB, and GB are powers of 1000; KiB, MiB, and GiB are powers of 1024. A byte is 8 bits.",
  transfer:
    "kB, MB, and GB are powers of 1000; KiB, MiB, and GiB are powers of 1024. A byte is 8 bits.",
  time: "Months and years use the average Gregorian calendar: 30.436875 and 365.2425 days.",
};

export function UnitConverter({ locale, messages }: UnitConverterProps): React.JSX.Element {
  const [categoryId, setCategoryId] = useState("length");
  const category = findUnitCategory(categoryId);
  const [fromId, setFromId] = useState(category.defaultFrom);
  const [toId, setToId] = useState(category.defaultTo);
  const [value, setValue] = useState(1);
  const fromUnit = findUnit(category, fromId);
  const toUnit = findUnit(category, toId);
  const result = convertUnit(value, fromUnit, toUnit);
  const note = categoryNotes[category.id];

  function labelUnit(unit: UnitDefinition) {
    return unit.name ? `${messages[unit.name]} (${unit.symbol})` : unit.symbol;
  }

  const unitOptions = category.units.map(function createOption(unit) {
    return { value: unit.id, label: labelUnit(unit) };
  });

  return (
    <>
      <IosListSection className="px-0" footer={note ? messages[note] : undefined}>
        <ToolSelectRow
          label={messages.Category}
          value={category.id}
          options={unitCategories.map(function createCategoryOption(item) {
            return { value: item.id, label: messages[item.name] };
          })}
          onChange={function selectCategory(nextId) {
            const nextCategory = findUnitCategory(nextId);
            setCategoryId(nextId);
            setFromId(nextCategory.defaultFrom);
            setToId(nextCategory.defaultTo);
          }}
        />
        <ToolNumberRow
          label={messages.Value}
          value={value}
          unit={fromUnit.symbol}
          onChange={setValue}
        />
        <ToolSelectRow
          label={messages.From}
          value={fromUnit.id}
          options={unitOptions}
          onChange={setFromId}
        />
        <ToolSelectRow
          label={messages.To}
          value={toUnit.id}
          options={unitOptions}
          onChange={setToId}
        />
        <li className={cn(toolRowClassName, "justify-end")}>
          <button
            type="button"
            className={cn(iosChipButtonClassName, "gap-1.5 [&_svg]:size-4")}
            onClick={function swapUnits() {
              setFromId(toUnit.id);
              setToId(fromUnit.id);
            }}
          >
            <ArrowUpDownIcon aria-hidden="true" />
            {messages.Swap}
          </button>
        </li>
      </IosListSection>
      <ResultHero
        label={labelUnit(toUnit)}
        value={
          Number.isNaN(value)
            ? messages["Enter a number to convert."]
            : `${formatPrecise(locale, result)} ${toUnit.symbol}`
        }
        detail={`1 ${fromUnit.symbol} = ${formatPrecise(locale, convertUnit(1, fromUnit, toUnit))} ${toUnit.symbol}`}
      />
      <IosListSection className="px-0" header={messages["All units"]}>
        {category.units.map(function renderUnit(unit) {
          const converted = convertUnit(value, fromUnit, unit);
          return (
            <ToolCopyValueRow
              key={unit.id}
              label={labelUnit(unit)}
              value={
                Number.isNaN(value) ? "" : `${formatPrecise(locale, converted)} ${unit.symbol}`
              }
              copyLabel={messages.Copy}
              copiedLabel={messages.Copied}
            />
          );
        })}
      </IosListSection>
    </>
  );
}
