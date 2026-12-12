"use client";

import { useSyncExternalStore } from "react";

import type { StockIdentity } from "./types";

import { readStoredValue, writeStoredValue } from "../../../lib/browser-storage";
import { defaultStocks, spaceXStock } from "./stock-defaults";
import { maximumWatchlistSymbols } from "./stock-page-state";

const storageKey = "stocks-watchlist:v1";
const previousDefaultSymbols = new Set(["AAPL", "MSFT", "NVDA"]);

let cachedStoredValue: string | null | undefined;
let cachedWatchlist: readonly StockIdentity[] = defaultStocks;

function parseWatchlist(storedValue: string | null): readonly StockIdentity[] {
  if (storedValue === null) return defaultStocks;
  try {
    const parsedValue = JSON.parse(storedValue) as unknown;
    if (!Array.isArray(parsedValue)) return defaultStocks;
    const validStocks = parsedValue
      .filter(function filterIsStockIdentity(entryValue) {
        return isStockIdentity(entryValue);
      })
      .slice(0, maximumWatchlistSymbols);
    if (validStocks.length === 0 && parsedValue.length > 0) return defaultStocks;
    return isPreviousDefaultWatchlist(validStocks) ? [...validStocks, spaceXStock] : validStocks;
  } catch {
    return defaultStocks;
  }
}

function getWatchlistSnapshot() {
  const storedValue = readStoredValue(storageKey);
  if (storedValue !== cachedStoredValue) {
    cachedStoredValue = storedValue;
    cachedWatchlist = parseWatchlist(storedValue);
  }
  return cachedWatchlist;
}

function getServerWatchlistSnapshot() {
  return null;
}

const listeners = new Set<() => void>();

function subscribeToWatchlist(listener: () => void) {
  listeners.add(listener);
  function synchronizeOtherTabs<EventType extends StorageEvent>(event: Readonly<EventType>) {
    if (event.key === null || event.key === storageKey) listener();
  }
  window.addEventListener("storage", synchronizeOtherTabs);
  return function unsubscribeFromWatchlist() {
    listeners.delete(listener);
    window.removeEventListener("storage", synchronizeOtherTabs);
  };
}

export function useStockWatchlist() {
  return useSyncExternalStore(
    subscribeToWatchlist,
    getWatchlistSnapshot,
    getServerWatchlistSnapshot,
  );
}

export function saveStockWatchlist(watchlist: readonly StockIdentity[]) {
  writeStoredValue(storageKey, JSON.stringify(watchlist));
  cachedStoredValue = readStoredValue(storageKey);
  cachedWatchlist = watchlist;
  for (const listener of listeners) listener();
}

function isStockIdentity(value: unknown): value is StockIdentity {
  if (typeof value !== "object" || value === null) return false;
  const stock = value as Partial<StockIdentity>;
  return (
    typeof stock.symbol === "string" &&
    /^[A-Z0-9.:-]{1,20}$/u.test(stock.symbol) &&
    typeof stock.name === "string" &&
    typeof stock.exchange === "string" &&
    typeof stock.currency === "string" &&
    /^[A-Z]{3}$/u.test(stock.currency)
  );
}

function isPreviousDefaultWatchlist(stocks: readonly StockIdentity[]) {
  return (
    stocks.length === previousDefaultSymbols.size &&
    stocks.every(function isPreviousDefault(stock) {
      return previousDefaultSymbols.has(stock.symbol);
    })
  );
}
