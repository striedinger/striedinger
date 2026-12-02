"use client";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { WorldClockMessageKey } from "./world-clock-messages";

import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { cities, type City } from "./cities";
import { CityClockList } from "./city-clock-list";
import { CitySearch } from "./city-search";
import { ZoneConverter } from "./zone-converter";

interface WorldClockProps {
  locale: string;
  messages: ToolMessages<WorldClockMessageKey>;
}

const defaultCityIds = ["new-york", "london", "tokyo", "sydney"];

function findCity(id: string) {
  return cities.find(function matchesId(city) {
    return city.id === id;
  });
}

export function WorldClock({ locale, messages }: WorldClockProps) {
  const [mode, setMode] = useState<"clocks" | "converter">("clocks");
  const [cityIds, setCityIds] = useState<readonly string[]>(defaultCityIds);
  const selectedCities = cityIds.map(findCity).filter(function isCity(city): city is City {
    return city !== undefined;
  });

  function moveCity(id: string, direction: -1 | 1) {
    setCityIds(function reorder(current) {
      const index = current.indexOf(id);
      const target = index + direction;
      if (index === -1 || target < 0 || target >= current.length) return current;
      const next = [...current];
      next[index] = current[target] ?? id;
      next[target] = id;
      return next;
    });
  }

  return (
    <>
      <IosSegmentedControl
        label={messages.Mode}
        value={mode}
        options={[
          { value: "clocks", label: messages.Clocks },
          { value: "converter", label: messages.Converter },
        ]}
        onChange={setMode}
      />
      {mode === "clocks" ? (
        <>
          <CitySearch
            messages={messages}
            selectedIds={cityIds}
            onAdd={function addCity(id) {
              setCityIds(function appendCity(current) {
                return current.includes(id) ? current : [...current, id];
              });
            }}
          />
          <CityClockList
            locale={locale}
            messages={messages}
            cities={selectedCities}
            onMove={moveCity}
            onRemove={function removeCity(id) {
              setCityIds(function withoutCity(current) {
                return current.filter(function keepCity(candidate) {
                  return candidate !== id;
                });
              });
            }}
          />
        </>
      ) : (
        <ZoneConverter locale={locale} messages={messages} cities={selectedCities} />
      )}
    </>
  );
}
