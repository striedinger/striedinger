"use client";
import type * as React from "react";

import { CrosshairIcon } from "@workspace/icons/crosshair-icon";
import { PinIcon } from "@workspace/icons/pin-icon";
import { TramIcon } from "@workspace/icons/tram-icon";
import { useState } from "react";

import type { TripPlace } from "./trip-place";
import type { SubwayMapLabels } from "./types";

import { findStations } from "./station-search";
import { searchablePlaces, stationById } from "./subway-map-data";
import { usePlaceSearch } from "./use-place-search";
import { useSavedStations } from "./use-saved-stations";

interface PlaceFieldProps {
  readonly label: string;
  readonly labels: SubwayMapLabels;
  readonly place: TripPlace | null;
  readonly onChange: (place: TripPlace) => void;
}

interface PlaceOption {
  readonly key: string;
  readonly name: string;
  readonly place: TripPlace;
}

const maximumStationOptions = 5;
const icons = { me: CrosshairIcon, station: TramIcon, address: PinIcon } as const;

function toStationOption(stationId: string): PlaceOption {
  return {
    key: stationId,
    name: stationById.get(stationId)?.name ?? "",
    place: { kind: "station", id: stationId },
  };
}

function getPlaceName(place: TripPlace | null, labels: SubwayMapLabels): string {
  if (!place) return "";
  if (place.kind === "me") return labels.yourLocation;
  return place.kind === "station" ? (stationById.get(place.id)?.name ?? "") : place.label;
}

function keepInputFocus<EventType extends React.PointerEvent>(event: Readonly<EventType>) {
  event.preventDefault();
}

export function PlaceField<Props extends PlaceFieldProps>({
  label,
  labels,
  place,
  onChange,
}: Readonly<Props>): React.JSX.Element {
  const [query, setQuery] = useState<string | null>(null);
  const [savedStations] = useSavedStations();
  const addresses = usePlaceSearch(query ?? "");
  const hasQuery = query !== null && query.trim() !== "";
  const stationIds = hasQuery
    ? findStations(searchablePlaces, query)
        .slice(0, maximumStationOptions)
        .map(function readId(station) {
          return station.id;
        })
    : savedStations;
  const options: PlaceOption[] = [
    ...(hasQuery ? [] : [{ key: "me", name: labels.yourLocation, place: { kind: "me" } as const }]),
    ...stationIds.map(function toOption(stationId) {
      return toStationOption(stationId);
    }),
    ...(hasQuery
      ? addresses.map(function toOption(address) {
          return {
            key: `${address.latitude},${address.longitude}`,
            name: address.label,
            place: address,
          };
        })
      : []),
  ];

  function choose(option: PlaceOption) {
    setQuery(null);
    onChange(option.place);
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }

  return (
    <div className="flex flex-col">
      <input
        type="text"
        aria-label={label}
        placeholder={label}
        autoComplete="off"
        enterKeyHint="search"
        maxLength={120}
        value={query ?? getPlaceName(place, labels)}
        className="h-11 min-w-0 rounded-ios-sm bg-ios-tertiary-fill px-3 text-ios-callout text-ios-label outline-none placeholder:text-ios-secondary-label focus-visible:ring-2 focus-visible:ring-ios-tint/50"
        onFocus={function startEditing() {
          setQuery("");
        }}
        onBlur={function stopEditing() {
          setQuery(null);
        }}
        onChange={function updateQuery(event: {
          readonly currentTarget: { readonly value: string };
        }) {
          setQuery(event.currentTarget.value);
        }}
        onKeyDown={function handleKey<EventType extends React.KeyboardEvent<HTMLInputElement>>(
          event: Readonly<EventType>,
        ) {
          const [firstOption] = options;
          if (event.key === "Enter" && firstOption) {
            event.preventDefault();
            choose(firstOption);
          }
          if (event.key === "Escape") {
            event.preventDefault();
            event.currentTarget.blur();
          }
        }}
      />
      {query === null ? null : (
        <ul className="m-0 list-none py-1 pl-0">
          {options.map(function renderOption(option) {
            const Icon = icons[option.place.kind];
            return (
              <li key={option.key}>
                <button
                  type="button"
                  className="flex min-h-11 w-full items-center gap-3 rounded-ios-sm px-2 py-1.5 text-left text-ios-subheadline text-ios-label outline-none hover:bg-ios-tertiary-fill focus-visible:bg-ios-tertiary-fill active:bg-ios-tertiary-fill [&_svg]:size-5 [&_svg]:shrink-0 [&_svg]:text-ios-secondary-label"
                  onPointerDown={keepInputFocus}
                  onClick={function chooseOption() {
                    choose(option);
                  }}
                >
                  <Icon />
                  <span className="min-w-0 flex-1 truncate">{option.name}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
