"use client";
import type * as React from "react";

import { ChevronLeftIcon } from "@workspace/icons/chevron-left-icon";
import { CloseIcon } from "@workspace/icons/close-icon";
import { MenuIcon } from "@workspace/icons/menu-icon";
import { SearchIcon } from "@workspace/icons/search-icon";
import { TramIcon } from "@workspace/icons/tram-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import Link from "next/link";
import { useId, useState } from "react";

import type { MapStation, SubwayMapLabels } from "./types";

import { useIosAppSwitcher } from "../../../../components/ios/ios-app-switcher-context";
import { TrainIcon } from "../train-icon";

interface MapSearchBarProps {
  readonly labels: SubwayMapLabels;
  readonly stations: readonly MapStation[];
  readonly selectedName: string | null;
  readonly onSelectStation: (station: MapStation) => void;
  readonly onClear: () => void;
}

const maximumSuggestions = 8;

function keepInputFocus<EventType extends React.PointerEvent>(event: Readonly<EventType>) {
  event.preventDefault();
}

function normalizeSearchText(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replaceAll(/[\u0300-\u036F]/gu, "")
    .replaceAll(/[^a-z0-9]+/gu, " ")
    .trim();
}

function findStations(stations: readonly MapStation[], query: string): MapStation[] {
  const normalizedQuery = normalizeSearchText(query);
  if (!normalizedQuery) return [];
  const seenNames = new Set<string>();
  return stations
    .filter(function matchesQuery(station) {
      return normalizeSearchText(station.name).includes(normalizedQuery);
    })
    .toSorted(function preferPrefixMatches(first, second) {
      return (
        Number(!normalizeSearchText(first.name).startsWith(normalizedQuery)) -
        Number(!normalizeSearchText(second.name).startsWith(normalizedQuery))
      );
    })
    .filter(function isFirstWithRoutes(station) {
      const key = `${station.name}|${station.routes.join("")}`;
      if (seenNames.has(key)) return false;
      seenNames.add(key);
      return true;
    })
    .slice(0, maximumSuggestions);
}

export function MapSearchBar<Props extends MapSearchBarProps>({
  labels,
  stations,
  selectedName,
  onSelectStation,
  onClear,
}: Readonly<Props>): React.JSX.Element {
  const listboxId = useId();
  const appSwitcher = useIosAppSwitcher();
  const [query, setQuery] = useState("");
  const [isEditing, setIsEditing] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const displayedValue = isEditing ? query : (selectedName ?? query);
  const suggestions = isEditing ? findStations(stations, query) : [];
  const isExpanded = isEditing && query.trim().length > 0;

  function chooseStation(station: MapStation) {
    setIsEditing(false);
    setQuery("");
    setActiveIndex(-1);
    onSelectStation(station);
  }

  function clearSearch() {
    setQuery("");
    setActiveIndex(-1);
    onClear();
  }

  function handleKeyDown<EventType extends React.KeyboardEvent<HTMLInputElement>>(
    event: Readonly<EventType>,
  ) {
    if (event.key === "ArrowDown" && suggestions.length > 0) {
      event.preventDefault();
      setActiveIndex((activeIndex + 1) % suggestions.length);
    } else if (event.key === "ArrowUp" && suggestions.length > 0) {
      event.preventDefault();
      setActiveIndex(activeIndex <= 0 ? suggestions.length - 1 : activeIndex - 1);
    } else if (event.key === "Enter") {
      const station = suggestions[Math.max(0, activeIndex)];
      if (station) {
        event.preventDefault();
        chooseStation(station);
      }
    } else if (event.key === "Escape") {
      setIsEditing(false);
      setActiveIndex(-1);
      event.currentTarget.blur();
    }
  }

  return (
    <div
      className={cn(
        "pointer-events-auto w-full overflow-hidden bg-ios-grouped-cell shadow-ios-raised sm:w-98",
        isExpanded ? "rounded-ios-xl" : "rounded-full",
      )}
    >
      <div className="flex h-12 items-center gap-1 pr-1.5 pl-1.5">
        <Link
          href="/mta"
          aria-label={labels.backToArrivals}
          className="flex size-10 shrink-0 items-center justify-center rounded-full text-ios-tint outline-none hover:bg-ios-tertiary-fill focus-visible:ring-2 focus-visible:ring-ios-tint/50 [&_svg]:size-5.5"
        >
          <ChevronLeftIcon />
        </Link>
        {appSwitcher ? (
          <button
            type="button"
            aria-label={appSwitcher.labels.open}
            aria-haspopup="dialog"
            className="flex size-10 shrink-0 items-center justify-center rounded-full text-ios-secondary-label outline-none hover:bg-ios-tertiary-fill focus-visible:ring-2 focus-visible:ring-ios-tint/50 [&_svg]:size-5.5"
            onClick={appSwitcher.openAppSwitcher}
            onPointerEnter={appSwitcher.prepareAppSwitcher}
            onFocus={appSwitcher.prepareAppSwitcher}
          >
            <MenuIcon />
          </button>
        ) : null}
        <input
          type="search"
          role="combobox"
          aria-label={labels.searchPlaceholder}
          aria-haspopup="grid"
          aria-autocomplete="list"
          aria-expanded={isExpanded}
          aria-controls={listboxId}
          aria-activedescendant={
            activeIndex >= 0 ? `${listboxId}-option-${activeIndex}` : undefined
          }
          autoComplete="off"
          enterKeyHint="search"
          maxLength={80}
          placeholder={labels.searchPlaceholder}
          value={displayedValue}
          className="h-full min-w-0 flex-1 bg-transparent px-2 text-ios-callout text-ios-label outline-none placeholder:text-ios-secondary-label [&::-webkit-search-cancel-button]:hidden"
          onChange={function updateQuery(event: {
            readonly currentTarget: { readonly value: string };
          }) {
            setQuery(event.currentTarget.value);
            setIsEditing(true);
            setActiveIndex(-1);
          }}
          onFocus={function startEditing() {
            setQuery(selectedName ?? query);
            setIsEditing(true);
          }}
          onBlur={function stopEditing() {
            setIsEditing(false);
            setActiveIndex(-1);
          }}
          onKeyDown={handleKeyDown}
        />
        {displayedValue ? (
          <button
            type="button"
            aria-label={labels.clearSearch}
            className="flex size-10 shrink-0 items-center justify-center rounded-full text-ios-secondary-label outline-none hover:bg-ios-tertiary-fill focus-visible:ring-2 focus-visible:ring-ios-tint/50 [&_svg]:size-5"
            onPointerDown={keepInputFocus}
            onClick={clearSearch}
          >
            <CloseIcon />
          </button>
        ) : (
          <span className="flex size-10 shrink-0 items-center justify-center text-ios-tint [&_svg]:size-5.5">
            <SearchIcon />
          </span>
        )}
      </div>
      {isExpanded ? (
        <div
          id={listboxId}
          role="grid"
          aria-label={labels.searchPlaceholder}
          className="max-h-[60dvh] overflow-y-auto border-t border-ios-separator pb-2"
        >
          <table className="block">
            <tbody className="block">
              {suggestions.map(function renderSuggestion(station, index) {
                const isHighlighted = index === activeIndex;
                return (
                  <tr key={station.id} className="block">
                    <td
                      id={`${listboxId}-option-${index}`}
                      aria-selected={isHighlighted}
                      aria-label={station.name}
                      className="block"
                    >
                      <button
                        type="button"
                        tabIndex={-1}
                        data-highlighted={isHighlighted || undefined}
                        className="flex w-full items-center gap-3 px-4 py-2.5 text-left outline-none hover:bg-ios-tertiary-fill data-highlighted:bg-ios-tertiary-fill"
                        onPointerDown={keepInputFocus}
                        onPointerEnter={function highlightSuggestion() {
                          setActiveIndex(index);
                        }}
                        onClick={function selectSuggestion() {
                          chooseStation(station);
                        }}
                      >
                        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-ios-tertiary-fill text-ios-secondary-label [&_svg]:size-4.5">
                          <TramIcon />
                        </span>
                        <span className="flex min-w-0 flex-1 flex-col gap-1">
                          <Text
                            as="span"
                            numberOfLines={1}
                            className="block text-ios-subheadline text-ios-label"
                          >
                            {station.name}
                          </Text>
                          <span className="flex flex-wrap gap-0.5">
                            {station.routes.map(function renderRoute(route) {
                              return <TrainIcon key={route} route={route} size="small" />;
                            })}
                          </span>
                        </span>
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {suggestions.length === 0 ? (
            <Text className="px-4 py-3 text-ios-subheadline text-ios-secondary-label">
              {labels.noResults}
            </Text>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
