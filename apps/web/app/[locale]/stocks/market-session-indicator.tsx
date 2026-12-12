"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useEffect, useState } from "react";

import { getDateTimeFormat } from "../../../lib/intl-cache";

interface MarketSessionIndicatorProps {
  readonly exchange: string;
  readonly labels: {
    readonly afterHours: string;
    readonly closed: string;
    readonly open: string;
    readonly preMarket: string;
  };
}

type MarketSession = "after-hours" | "closed" | "open" | "pre-market";

const supportedUnitedStatesExchanges = ["NASDAQ", "NYSE", "AMEX", "ARCA", "CBOE", "OTC"];
const sessionStyles: Record<MarketSession, string> = {
  "after-hours": "bg-ios-purple",
  closed: "bg-ios-gray",
  open: "bg-ios-green",
  "pre-market": "bg-ios-orange",
};

export function MarketSessionIndicator({
  exchange,
  labels,
}: MarketSessionIndicatorProps): React.JSX.Element | null {
  const [session, setSession] = useState<MarketSession | null>(null);
  const isSupportedExchange = supportedUnitedStatesExchanges.some(function matchesExchange(name) {
    return exchange.toUpperCase().includes(name);
  });

  useEffect(
    function updateMarketSession(): (() => void) | undefined {
      if (!isSupportedExchange) return undefined;
      function refreshSession() {
        if (document.hidden) return;
        setSession(getUnitedStatesMarketSession(new Date()));
      }
      const timeoutId = window.setTimeout(refreshSession, 0);
      const intervalId = window.setInterval(refreshSession, 30_000);
      document.addEventListener("visibilitychange", refreshSession);
      return function stopSessionUpdates() {
        window.clearTimeout(timeoutId);
        window.clearInterval(intervalId);
        document.removeEventListener("visibilitychange", refreshSession);
      };
    },
    [isSupportedExchange],
  );

  if (!isSupportedExchange) return null;
  const sessionLabel = session
    ? {
        "after-hours": labels.afterHours,
        closed: labels.closed,
        open: labels.open,
        "pre-market": labels.preMarket,
      }[session]
    : labels.closed;

  return (
    <Text
      as="span"
      aria-live="polite"
      className={`inline-flex min-w-28 items-center gap-1.5 text-ios-footnote whitespace-nowrap text-ios-secondary-label transition-opacity duration-300 ${session ? "opacity-100" : "opacity-0"}`}
    >
      <span
        aria-hidden="true"
        className={`size-1.5 shrink-0 rounded-full ${session ? sessionStyles[session] : sessionStyles.closed}`}
      />
      {sessionLabel}
    </Text>
  );
}

function getUnitedStatesMarketSession(date: Readonly<Date>): MarketSession {
  const dateParts = getDateTimeFormat("en-US", {
    timeZone: "America/New_York",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const weekday = dateParts.find(function findWeekday<PartType extends Intl.DateTimeFormatPart>(
    part: Readonly<PartType>,
  ) {
    return part.type === "weekday";
  })?.value;
  if (weekday === "Sat" || weekday === "Sun") return "closed";
  const hour = Number(
    dateParts.find(function findHour<PartType extends Intl.DateTimeFormatPart>(
      part: Readonly<PartType>,
    ) {
      return part.type === "hour";
    })?.value,
  );
  const minute = Number(
    dateParts.find(function findMinute<PartType extends Intl.DateTimeFormatPart>(
      part: Readonly<PartType>,
    ) {
      return part.type === "minute";
    })?.value,
  );
  const minutesAfterMidnight = hour * 60 + minute;
  if (minutesAfterMidnight >= 4 * 60 && minutesAfterMidnight < 9 * 60 + 30) return "pre-market";
  if (minutesAfterMidnight >= 9 * 60 + 30 && minutesAfterMidnight < 16 * 60) return "open";
  if (minutesAfterMidnight >= 16 * 60 && minutesAfterMidnight < 20 * 60) return "after-hours";
  return "closed";
}
