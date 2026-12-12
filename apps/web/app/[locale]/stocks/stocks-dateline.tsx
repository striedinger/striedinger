"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useSyncExternalStore } from "react";

import { getDateTimeFormat } from "../../../lib/intl-cache";
import { hasText } from "../../../lib/values";

function subscribeToNothing() {
  return function unsubscribeFromNothing() {};
}

function getToday() {
  return new Date().toDateString();
}

function getNoDate() {
  return null;
}

export function StocksDateline({ locale }: { readonly locale: string }): React.JSX.Element {
  const today = useSyncExternalStore(subscribeToNothing, getToday, getNoDate);
  return (
    <Text className="h-8.5 px-4 text-ios-title1 font-bold text-ios-secondary-label">
      {hasText(today)
        ? getDateTimeFormat(locale, { month: "long", day: "numeric" }).format(new Date(today))
        : null}
    </Text>
  );
}
