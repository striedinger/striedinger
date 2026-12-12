"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { TipCalculatorMessageKey } from "./tip-calculator-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { formatCurrency } from "../shared/calculator-format";
import { CalculatorTable } from "../shared/calculator-table";
import { ListActionRow } from "../shared/list-action-row";
import { nextItemId } from "../shared/list-items";
import { ResultHero } from "../shared/result-hero";
import { PersonItemsRow } from "./person-items-row";
import { splitUnevenly, sumAmounts } from "./tip";

interface ItemSplitPanelProps {
  readonly currency: string;
  readonly locale: string;
  readonly messages: ToolMessages<TipCalculatorMessageKey>;
  readonly shared: number;
  readonly tax: number;
  readonly tipOnPreTax: boolean;
  readonly tipPercent: number;
}

interface PersonItems {
  readonly id: number;
  readonly items: string;
  readonly name: string;
}

const maxPeople = 20;

export function ItemSplitPanel({
  currency,
  locale,
  messages,
  shared,
  tax,
  tipOnPreTax,
  tipPercent,
}: ItemSplitPanelProps): React.JSX.Element {
  const [people, setPeople] = useState<readonly PersonItems[]>([
    { id: 1, name: "", items: "24.5 + 4" },
    { id: 2, name: "", items: "18" },
    { id: 3, name: "", items: "32 + 6.5" },
  ]);
  const amounts = people.map(function sumPerson(person) {
    return sumAmounts(person.items);
  });
  const hasInvalidAmount = amounts.some(function someIsNaN(entryValue) {
    return Number.isNaN(entryValue);
  });
  const shares = splitUnevenly({
    people: amounts.map(function toPerson(amount) {
      return { amount: Number.isNaN(amount) ? 0 : amount };
    }),
    shared,
    tax,
    tipOnPreTax,
    tipPercent,
  });
  const grandTotal = shares.reduce(function addTotal(
    sum,
    share: {
      readonly subtotal: number;
      readonly tax: number;
      readonly tip: number;
      readonly total: number;
    },
  ) {
    return sum + share.total;
  }, 0);

  function money(value: number) {
    return formatCurrency(locale, currency, value);
  }

  function personName(person: PersonItems, index: number) {
    return person.name.trim() || formatMessage(messages["Person {number}"], { number: index + 1 });
  }

  return (
    <>
      <IosListSection
        className="px-0"
        header={messages.People}
        footer={
          hasInvalidAmount
            ? messages["Enter amounts as numbers separated by +."]
            : messages[
                "Shared items are split equally; tax is shared in proportion to what each person ordered."
              ]
        }
      >
        {people.map(function renderPerson(person, index) {
          return (
            <PersonItemsRow
              key={person.id}
              name={person.name}
              nameLabel={formatMessage(messages["Person {number}"], { number: index + 1 })}
              items={person.items}
              itemsLabel={messages["Items, such as 12.50 + 8"]}
              invalid={Number.isNaN(amounts[index])}
              removeLabel={messages.Remove}
              onRemove={
                people.length > 1
                  ? function removePerson() {
                      setPeople(
                        people.filter(function keepOthers(item) {
                          return item.id !== person.id;
                        }),
                      );
                    }
                  : undefined
              }
              onChange={function updatePerson(name, items) {
                setPeople(
                  people.map(function replacePerson(item) {
                    return item.id === person.id ? { ...item, name, items } : item;
                  }),
                );
              }}
            />
          );
        })}
        <ListActionRow
          label={messages["Add person"]}
          disabled={people.length >= maxPeople}
          onClick={function addPerson() {
            setPeople([...people, { id: nextItemId(people), name: "", items: "" }]);
          }}
        />
      </IosListSection>
      <ResultHero label={messages.Total} value={money(grandTotal)} />
      <CalculatorTable
        heading={messages["Per person"]}
        columns={[messages.People, messages.Subtotal, messages.Tax, messages.Tip, messages.Total]}
        rows={people.map(function describePerson(person, index) {
          const share = shares[index];
          return [
            personName(person, index),
            money(share?.subtotal ?? Number.NaN),
            money(share?.tax ?? Number.NaN),
            money(share?.tip ?? Number.NaN),
            money(share?.total ?? Number.NaN),
          ];
        })}
      />
    </>
  );
}
