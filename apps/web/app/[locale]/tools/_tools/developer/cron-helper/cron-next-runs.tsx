"use client";
import type { Locale } from "@workspace/i18n";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { CronSchedule } from "./cron-expression";
import type { CronHelperMessageKey } from "./cron-helper-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { getDateTimeFormat, getRelativeTimeFormat } from "../../../../../../lib/intl-cache";
import { useNow } from "../../utilities/shared/use-now";
import { listTimeZones, useLocalTimeZone } from "../encoding-shared/use-local-time-zone";
import { getRelativeTime } from "../timestamp-converter/timestamp-formats";
import { getNextCronRuns } from "./cron-expression";

interface CronNextRunsProps {
  readonly locale: Locale;
  readonly messages: ToolMessages<CronHelperMessageKey>;
  readonly schedule: CronSchedule;
}

const runCounts = ["5", "10", "20", "50"] as const;

export function CronNextRuns({ locale, messages, schedule }: CronNextRunsProps): React.JSX.Element {
  const [count, setCount] = useState<(typeof runCounts)[number]>("5");
  const [selectedTimeZone, setSelectedTimeZone] = useState<string | null>(null);
  const localTimeZone = useLocalTimeZone();
  const timeZone = selectedTimeZone ?? localTimeZone;
  const now = useNow(30_000);
  const runs = now ? getNextCronRuns(schedule, now, timeZone, Number(count)) : [];
  const dateFormat = getDateTimeFormat(locale, {
    weekday: "short",
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    ...(schedule.hasSeconds ? { second: "2-digit" } : {}),
    timeZone,
    timeZoneName: "short",
  });
  const relativeFormat = getRelativeTimeFormat(locale, { numeric: "auto" });

  return (
    <>
      <IosListSection className="px-0">
        <ToolSelectRow
          label={messages["Time zone"]}
          value={timeZone}
          options={listTimeZones().map(function createOption(value) {
            return { value, label: value.replaceAll("_", " ") };
          })}
          onChange={setSelectedTimeZone}
        />
        <ToolSelectRow
          label={messages["How many"]}
          value={count}
          options={runCounts.map(function createOption(value) {
            return { value, label: value };
          })}
          onChange={setCount}
        />
      </IosListSection>
      <IosListSection
        className="px-0"
        header={messages["Next runs"]}
        footer={
          now && runs.length === 0
            ? messages["This schedule never runs in the next 30 years."]
            : messages["Everything runs on this device. Nothing is uploaded."]
        }
      >
        {runs.map(function renderRun(run) {
          const relative = getRelativeTime(run, now);
          return (
            <IosValueRow
              key={run}
              label={dateFormat.format(run)}
              value={relativeFormat.format(relative.value, relative.unit)}
            />
          );
        })}
      </IosListSection>
    </>
  );
}
