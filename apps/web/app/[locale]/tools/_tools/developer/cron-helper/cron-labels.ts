import type { CronFieldName } from "./cron-expression";
import type { CronHelperMessageKey } from "./cron-helper-messages";

export const cronFieldLabels = {
  second: "Second",
  minute: "Minute",
  hour: "Hour",
  "day-of-month": "Day of month",
  month: "Month",
  "day-of-week": "Day of week",
} as const satisfies Record<CronFieldName, CronHelperMessageKey>;

export const cronPresets: readonly {
  readonly expression: string;
  readonly label: CronHelperMessageKey;
}[] = [
  { expression: "* * * * *", label: "Every minute" },
  { expression: "*/5 * * * *", label: "Every 5 minutes" },
  { expression: "*/15 * * * *", label: "Every 15 minutes" },
  { expression: "0 * * * *", label: "Every hour" },
  { expression: "0 0 * * *", label: "Every day at midnight" },
  { expression: "0 9 * * *", label: "Every day at 9:00" },
  { expression: "0 9 * * 1-5", label: "Weekdays at 9:00" },
  { expression: "0 9 * * MON", label: "Every Monday at 9:00" },
  { expression: "0 0 1 * *", label: "First day of every month" },
  { expression: "0 0 L * *", label: "Last day of every month" },
  { expression: "0 0 * * 5L", label: "Last Friday of every month" },
  { expression: "0 0 1 1,4,7,10 *", label: "Every quarter" },
  { expression: "@yearly", label: "Every year" },
];
