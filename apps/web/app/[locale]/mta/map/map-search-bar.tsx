"use client";
import type * as React from "react";

import { ChevronLeftIcon } from "@workspace/icons/chevron-left-icon";
import { CloseIcon } from "@workspace/icons/close-icon";
import { DirectionsIcon } from "@workspace/icons/directions-icon";
import { MenuIcon } from "@workspace/icons/menu-icon";
import { StarIcon } from "@workspace/icons/star-icon";
import { TramIcon } from "@workspace/icons/tram-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import Link from "next/link";
import { useId, useState } from "react";

import type { MapStation, SubwayMapLabels } from "./types";

import { useIosAppSwitcher } from "../../../../components/ios/ios-app-switcher-context";
import { TrainIcon } from "../train-icon";
import { findStations } from "./station-search";
import { useSavedStations } from "./use-saved-stations";

interface MapSearchBarProps {
  readonly labels: SubwayMapLabels;
  readonly stations: readonly MapStation[];
  readonly selectedName: string | null;
  readonly onSelectStation: (station: MapStation) => void;
  readonly renderDepartures: (stationId: string) => React.ReactNode;
  readonly onOpenDirections: () => void;
  readonly onClear: () => void;
  readonly readNearbyStations: () => readonly MapStation[];
}

function keepInputFocus<EventType extends React.PointerEvent>(event: Readonly<EventType>) {
  event.preventDefault();
}

export function MapSearchBar<Props extends MapSearchBarProps>({
  labels,
  stations,
  selectedName,
  onSelectStation,
  onClear,
  onOpenDirections,
  renderDepartures,
  readNearbyStations,
}: Readonly<Props>): React.JSX.Element {
  const listboxId = useId();
  const appSwitcher = useIosAppSwitcher();
  const [query, setQuery] = useState("");
  const [isEditing, setIsEditing] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [nearbyStations, setNearbyStations] = useState<readonly MapStation[]>([]);
  const displayedValue = isEditing ? query : (selectedName ?? query);
  const hasQuery = query.trim().length > 0;
  const [savedIds] = useSavedStations();
  const savedStations = savedIds.flatMap(function findSaved(id) {
    const station = stations.find(function isSaved(candidate) {
      return candidate.id === id;
    });
    return station ? [station] : [];
  });
  const matches = hasQuery
    ? findStations(stations, query)
    : [
        ...savedStations,
        ...nearbyStations.filter(function isUnsaved(station) {
          return !savedIds.includes(station.id);
        }),
      ];
  const suggestions = isEditing ? matches : [];
  const isExpanded = isEditing && (hasQuery || matches.length > 0);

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
        "pointer-events-auto relative z-10 w-full bg-ios-grouped-cell shadow-ios-raised sm:w-98",
        isExpanded ? "rounded-t-ios-xl" : "rounded-full",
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
            setNearbyStations(readNearbyStations());
            setIsEditing(true);
          }}
          onBlur={function stopEditing() {
            if (selectedName !== null) setQuery("");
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
          <button
            type="button"
            aria-label={labels.directions}
            className="flex size-10 shrink-0 items-center justify-center rounded-full text-ios-tint outline-none hover:bg-ios-tertiary-fill focus-visible:ring-2 focus-visible:ring-ios-tint/50 [&_svg]:size-6"
            onClick={onOpenDirections}
          >
            <DirectionsIcon />
          </button>
        )}
      </div>
      {isExpanded ? (
        <div
          id={listboxId}
          role="grid"
          aria-label={labels.searchPlaceholder}
          className="absolute inset-x-0 top-full overflow-hidden rounded-b-ios-xl border-t border-ios-separator bg-ios-grouped-cell shadow-ios-raised"
        >
          <div className="max-h-[60dvh] overflow-y-auto overscroll-contain pb-2">
            <table className="block">
              <tbody className="block">
                {suggestions.map(function renderSuggestion(station, index) {
                  const isHighlighted = index === activeIndex;
                  const isSaved = !hasQuery && index < savedStations.length;
                  const heading = isSaved ? labels.savedStations : labels.nearbyStations;
                  const hasHeading = !hasQuery && (index === 0 || index === savedStations.length);
                  return (
                    <tr key={station.id} className="block">
                      <td
                        id={`${listboxId}-option-${index}`}
                        aria-selected={isHighlighted}
                        aria-label={station.name}
                        className="block"
                      >
                        {hasHeading ? (
                          <Text className="px-4 pt-3 pb-1 text-ios-footnote font-semibold text-ios-secondary-label">
                            {heading}
                          </Text>
                        ) : null}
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
                            {isSaved ? <StarIcon /> : <TramIcon />}
                          </span>
                          <span className="flex min-w-0 flex-1 flex-col gap-1">
                            <Text
                              as="span"
                              numberOfLines={1}
                              className="block text-ios-subheadline text-ios-label"
                            >
                              {station.name}
                            </Text>
                            {isSaved ? (
                              renderDepartures(station.id)
                            ) : (
                              <span className="flex flex-wrap gap-0.5">
                                {station.routes.map(function renderRoute(route) {
                                  return <TrainIcon key={route} route={route} size="small" />;
                                })}
                              </span>
                            )}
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
        </div>
      ) : null}
    </div>
  );
}
