"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { City } from "./cities";
import type { WorldClockMessageKey } from "./world-clock-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { getDateTimeFormat } from "../../../../../../lib/intl-cache";
import { useNow } from "../shared/use-now";
import { useLocalTimeZone } from "../shared/use-today";
import {
  formatUtcOffset,
  getZonedParts,
  getZoneOffsetMinutes,
  listTimeZones,
  toLocalDateTimeValue,
  zonedDateTimeToEpoch,
} from "./time-zone-math";

interface ZoneConverterProps {
  readonly cities: readonly City[];
  readonly locale: string;
  readonly messages: ToolMessages<WorldClockMessageKey>;
}

const hoursOfDay = Array.from({ length: 24 }, function hourAt(_, hour) {
  return hour;
});

function isWorkingHour(hour: number) {
  return hour >= 9 && hour < 18;
}

function isFringeHour(hour: number) {
  return (hour >= 7 && hour < 9) || (hour >= 18 && hour < 22);
}

function formatMinutesOfDay(minutes: number) {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

export function ZoneConverter({ cities, locale, messages }: ZoneConverterProps): React.JSX.Element {
  const localTimeZone = useLocalTimeZone();
  const now = useNow(60_000);
  const [sourceZoneChoice, setSourceZoneChoice] = useState<string | null>(null);
  const [dateTimeText, setDateTimeText] = useState<string | null>(null);
  const sourceZone = sourceZoneChoice ?? localTimeZone;
  const defaultValue = now ? toLocalDateTimeValue(sourceZone, now - (now % 3_600_000)) : "";
  const value = dateTimeText ?? defaultValue;
  const datePart = value.slice(0, 10);
  const timeMatch = /T(\d{2}):(\d{2})/u.exec(value);
  const minutesOfDay = timeMatch ? Number(timeMatch[1]) * 60 + Number(timeMatch[2]) : 0;
  const instant = value ? zonedDateTimeToEpoch(value, sourceZone) : undefined;
  const dayStart = value ? zonedDateTimeToEpoch(`${datePart}T00:00`, sourceZone) : undefined;
  const zones = [
    { id: "source", name: sourceZone.replaceAll("_", " "), timeZone: sourceZone },
    ...cities.map(function toZone(city) {
      return { id: city.id, name: city.name, timeZone: city.timeZone };
    }),
  ];
  const everyoneWorking =
    instant !== undefined &&
    zones.every(function isWorking(zone: {
      readonly id: string;
      readonly name: string;
      readonly timeZone: string;
    }) {
      return isWorkingHour(getZonedParts(zone.timeZone, instant).hour);
    });

  return (
    <>
      <IosListSection className="px-0">
        <ToolSelectRow
          label={messages["From time zone"]}
          value={sourceZone}
          options={listTimeZones().map(function createOption(zone) {
            return { value: zone, label: zone.replaceAll("_", " ") };
          })}
          onChange={setSourceZoneChoice}
        />
        <ToolTextInputRow
          type="datetime-local"
          label={messages["Date and time"]}
          value={value}
          onChange={setDateTimeText}
        />
        <ToolSliderRow
          label={messages["Time of day"]}
          min={0}
          max={1_425}
          step={15}
          value={minutesOfDay}
          formatValue={formatMinutesOfDay}
          onChange={function moveTime(minutes) {
            if (datePart) setDateTimeText(`${datePart}T${formatMinutesOfDay(minutes)}`);
          }}
        />
      </IosListSection>
      <div aria-live="polite">
        <IosListSection
          className="px-0"
          footer={
            instant === undefined
              ? null
              : everyoneWorking
                ? messages["Everyone is within working hours at this time."]
                : messages["Someone is outside working hours at this time."]
          }
        >
          {zones.map(function renderZone(zone: {
            readonly id: string;
            readonly name: string;
            readonly timeZone: string;
          }) {
            return (
              <li
                key={zone.id}
                className="relative flex flex-col gap-2 px-4 py-3 not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-4 not-last:after:h-px not-last:after:scale-y-50 not-last:after:bg-ios-separator"
              >
                <span className="flex items-baseline justify-between gap-3">
                  <Text
                    as="span"
                    className="min-w-0 truncate text-ios-body font-semibold text-ios-label"
                  >
                    {zone.name}
                  </Text>
                  <Text as="span" className="shrink-0 text-ios-body text-ios-label tabular-nums">
                    {instant === undefined
                      ? "—"
                      : getDateTimeFormat(locale, {
                          weekday: "short",
                          month: "short",
                          day: "numeric",
                          hour: "numeric",
                          minute: "2-digit",
                          timeZone: zone.timeZone,
                        }).format(instant)}
                  </Text>
                </span>
                <Text as="span" className="text-ios-footnote text-ios-secondary-label">
                  {instant === undefined
                    ? ""
                    : formatUtcOffset(getZoneOffsetMinutes(zone.timeZone, instant))}
                </Text>
                {dayStart === undefined ? null : (
                  <div aria-hidden="true" className="relative grid grid-cols-24 gap-px">
                    {hoursOfDay.map(function renderHour(sourceHour) {
                      const hour = getZonedParts(
                        zone.timeZone,
                        dayStart + sourceHour * 3_600_000,
                      ).hour;
                      return (
                        <span
                          key={sourceHour}
                          className={cn(
                            "flex h-6 items-center justify-center text-ios-caption2 tabular-nums first:rounded-l-ios-xs last:rounded-r-ios-xs",
                            isWorkingHour(hour)
                              ? "bg-ios-green/70 text-white"
                              : isFringeHour(hour)
                                ? "bg-ios-yellow/50 text-ios-label"
                                : "bg-ios-fill text-ios-secondary-label",
                          )}
                        >
                          <span className="hidden sm:inline">{hour}</span>
                        </span>
                      );
                    })}
                    <span
                      className="pointer-events-none absolute -inset-y-1 w-0.5 rounded-full bg-ios-tint"
                      style={{ left: `${(minutesOfDay / 1_440) * 100}%` }}
                    />
                  </div>
                )}
              </li>
            );
          })}
        </IosListSection>
      </div>
      <div className="flex flex-wrap gap-4 px-5">
        <Text className="flex items-center gap-1.5 text-ios-footnote text-ios-secondary-label">
          <span aria-hidden="true" className="size-3 rounded-ios-xs bg-ios-green/70" />
          {messages["Working hours"]}
        </Text>
        <Text className="flex items-center gap-1.5 text-ios-footnote text-ios-secondary-label">
          <span aria-hidden="true" className="size-3 rounded-ios-xs bg-ios-yellow/50" />
          {messages["Early or late"]}
        </Text>
        <Text className="flex items-center gap-1.5 text-ios-footnote text-ios-secondary-label">
          <span aria-hidden="true" className="size-3 rounded-ios-xs bg-ios-fill" />
          {messages.Night}
        </Text>
      </div>
    </>
  );
}
