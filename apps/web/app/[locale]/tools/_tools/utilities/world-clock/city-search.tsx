"use client";
import type * as React from "react";

import { PlusIcon } from "@workspace/icons/plus-icon";
import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { WorldClockMessageKey } from "./world-clock-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSearchField } from "../../../../../../components/ios/ios-search-field";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { cities } from "./cities";

interface CitySearchProps {
  readonly messages: ToolMessages<WorldClockMessageKey>;
  readonly onAdd: (id: string) => void;
  readonly selectedIds: readonly string[];
}

const maximumResults = 8;

function normalize(text: string) {
  return text.normalize("NFKD").replaceAll(/\p{M}/gu, "").toLowerCase();
}

export function CitySearch({ messages, onAdd, selectedIds }: CitySearchProps): React.JSX.Element {
  const [query, setQuery] = useState("");
  const normalizedQuery = normalize(query.trim());
  const matches = normalizedQuery
    ? cities
        .filter(function matchesQuery(city) {
          return (
            !selectedIds.includes(city.id) &&
            (normalize(city.name).includes(normalizedQuery) ||
              normalize(city.timeZone).includes(normalizedQuery))
          );
        })
        .slice(0, maximumResults)
    : [];

  return (
    <div className="flex flex-col gap-2">
      <IosSearchField
        value={query}
        placeholder={messages["Search cities"]}
        aria-label={messages["Search cities"]}
        cancelLabel={messages.Cancel}
        clearLabel={messages.Clear}
        onValueChange={setQuery}
      />
      {normalizedQuery ? (
        <IosListSection className="px-0">
          {matches.length === 0 ? (
            <li className="px-4 py-3">
              <Text className="text-ios-body text-ios-secondary-label">
                {messages["No cities match."]}
              </Text>
            </li>
          ) : (
            matches.map(function renderMatch(city) {
              return (
                <li
                  key={city.id}
                  className="relative not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-4 not-last:after:h-px not-last:after:scale-y-50 not-last:after:bg-ios-separator"
                >
                  <button
                    type="button"
                    aria-label={formatMessage(messages["Add {city}"], { city: city.name })}
                    className="flex min-h-11 w-full items-center justify-between gap-3 px-4 py-2 text-left outline-none focus-visible:bg-ios-fill active:bg-ios-grouped-cell-pressed"
                    onClick={function addCity() {
                      onAdd(city.id);
                      setQuery("");
                    }}
                  >
                    <span className="flex min-w-0 flex-col">
                      <Text as="span" className="text-ios-body text-ios-label">
                        {city.name}
                      </Text>
                      <Text as="span" className="text-ios-footnote text-ios-secondary-label">
                        {city.timeZone.replaceAll("_", " ")}
                      </Text>
                    </span>
                    <PlusIcon aria-hidden="true" className="size-4.5 shrink-0 text-ios-tint" />
                  </button>
                </li>
              );
            })
          )}
        </IosListSection>
      ) : null}
    </div>
  );
}
