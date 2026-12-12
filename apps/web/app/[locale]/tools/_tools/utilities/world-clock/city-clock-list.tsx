"use client";
import type * as React from "react";

import { ChevronDownIcon } from "@workspace/icons/chevron-down-icon";
import { ChevronUpIcon } from "@workspace/icons/chevron-up-icon";
import { MoonIcon } from "@workspace/icons/moon-icon";
import { TrashIcon } from "@workspace/icons/trash-icon";
import { Text } from "@workspace/ui/components/text";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { City } from "./cities";
import type { WorldClockMessageKey } from "./world-clock-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSkeleton } from "../../../../../../components/ios/ios-skeleton";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import {
  getDateTimeFormat,
  getDisplayNames,
  getRelativeTimeFormat,
} from "../../../../../../lib/intl-cache";
import { useNow } from "../shared/use-now";
import { useLocalTimeZone } from "../shared/use-today";
import { formatUtcOffset, getZonedParts, getZoneOffsetMinutes } from "./time-zone-math";

interface CityClockListProps {
  readonly cities: readonly City[];
  readonly locale: string;
  readonly messages: ToolMessages<WorldClockMessageKey>;
  readonly onMove: (id: string, direction: -1 | 1) => void;
  readonly onRemove: (id: string) => void;
}

const rowButtonClassName =
  "flex size-8 items-center justify-center rounded-full text-ios-tint outline-none focus-visible:bg-ios-fill active:bg-ios-fill disabled:text-ios-tertiary-label [&_svg]:size-4";

function getDayIndex(timeZone: string, now: number) {
  const { year, month, day } = getZonedParts(timeZone, now);
  return Date.UTC(year, month - 1, day) / 86_400_000;
}

export function CityClockList({
  cities,
  locale,
  messages,
  onMove,
  onRemove,
}: CityClockListProps): React.JSX.Element {
  const now = useNow(1_000);
  const localTimeZone = useLocalTimeZone();
  const localOffset = now ? getZoneOffsetMinutes(localTimeZone, now) : 0;
  const localDay = now ? getDayIndex(localTimeZone, now) : 0;
  const regionNames = getDisplayNames(locale, { type: "region" });

  return (
    <IosListSection
      className="px-0"
      header={
        now
          ? `${messages["Local time"]} · ${getDateTimeFormat(locale, { timeStyle: "medium" }).format(now)} · ${formatUtcOffset(localOffset)}`
          : messages["Local time"]
      }
    >
      {cities.map(function renderCity(city, index) {
        const parts = now ? getZonedParts(city.timeZone, now) : undefined;
        const isDay = parts ? parts.hour >= 6 && parts.hour < 18 : true;
        const offset = now ? getZoneOffsetMinutes(city.timeZone, now) : 0;
        const difference = offset - localOffset;
        const dayChange = now ? getDayIndex(city.timeZone, now) - localDay : 0;
        const differenceText = `${difference >= 0 ? "+" : "−"}${Math.floor(Math.abs(difference) / 60)}${Math.abs(difference) % 60 ? `:${String(Math.abs(difference) % 60).padStart(2, "0")}` : ""} h`;
        return (
          <li
            key={city.id}
            className="relative flex min-h-16 items-center gap-3 py-2.5 pr-2 pl-4 not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-4 not-last:after:h-px not-last:after:scale-y-50 not-last:after:bg-ios-separator"
          >
            <span className="flex min-w-0 flex-1 flex-col">
              <Text as="span" className="truncate text-ios-body font-semibold text-ios-label">
                {city.name}
              </Text>
              <Text as="span" className="truncate text-ios-footnote text-ios-secondary-label">
                {regionNames.of(city.region) ?? city.region}
              </Text>
              {now ? (
                <Text as="span" className="truncate text-ios-caption1 text-ios-tertiary-label">
                  {`${getRelativeTimeFormat(locale, { numeric: "auto" }).format(dayChange, "day")} · ${differenceText} · ${formatUtcOffset(offset)}`}
                </Text>
              ) : null}
            </span>
            <span className="flex shrink-0 items-center gap-1.5">
              <span
                aria-hidden="true"
                className={isDay ? "text-ios-orange" : "text-ios-purple [&_svg]:size-4"}
              >
                {isDay ? "☀" : <MoonIcon />}
              </span>
              <span className="sr-only">{isDay ? messages.Day : messages.Night}</span>
              {now ? (
                <Text as="time" className="text-ios-title2 font-light text-ios-label tabular-nums">
                  {getDateTimeFormat(locale, {
                    timeStyle: "short",
                    timeZone: city.timeZone,
                  }).format(now)}
                </Text>
              ) : (
                <IosSkeleton className="h-7 w-16" />
              )}
            </span>
            <span className="flex shrink-0 flex-col">
              <button
                type="button"
                disabled={index === 0}
                aria-label={formatMessage(messages["Move {city} up"], { city: city.name })}
                className={rowButtonClassName}
                onClick={function moveUp() {
                  onMove(city.id, -1);
                }}
              >
                <ChevronUpIcon aria-hidden="true" strokeWidth={2.6} />
              </button>
              <button
                type="button"
                disabled={index === cities.length - 1}
                aria-label={formatMessage(messages["Move {city} down"], { city: city.name })}
                className={rowButtonClassName}
                onClick={function moveDown() {
                  onMove(city.id, 1);
                }}
              >
                <ChevronDownIcon aria-hidden="true" strokeWidth={2.6} />
              </button>
            </span>
            <button
              type="button"
              aria-label={formatMessage(messages["Remove {city}"], { city: city.name })}
              className={`${rowButtonClassName} text-ios-red`}
              onClick={function removeCity() {
                onRemove(city.id);
              }}
            >
              <TrashIcon aria-hidden="true" />
            </button>
          </li>
        );
      })}
      {cities.length === 0 ? (
        <li className="px-4 py-3">
          <Text className="text-ios-body text-ios-secondary-label">
            {messages["Add cities to compare their times."]}
          </Text>
        </li>
      ) : null}
    </IosListSection>
  );
}
