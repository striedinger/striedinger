import type { StockTimeframe } from "./types";

import { singleSearchParam } from "../../../lib/search-params";
import { hasText } from "../../../lib/values";
import { stockTimeframes } from "./types";

interface StockPageState {
  readonly list: string[] | null;
  readonly query: string;
  readonly symbol: string | null;
  readonly timeframe: StockTimeframe;
}

const stockSymbolPattern = /^[A-Z0-9.:-]{1,20}$/u;
export const maximumWatchlistSymbols = 30;
export const defaultStockTimeframe: StockTimeframe = "1D";

export function getStockPageState(
  searchParams: Readonly<Record<string, string | readonly string[] | undefined>>,
): StockPageState {
  const requestedSymbol = singleSearchParam(searchParams["symbol"])?.trim().toUpperCase();
  const requestedTimeframe = singleSearchParam(searchParams["timeframe"])?.trim().toUpperCase();
  const requestedList = singleSearchParam(searchParams["list"]);
  const query =
    singleSearchParam(searchParams["q"])?.trim().replaceAll(/\s+/gu, " ").slice(0, 40) ?? "";
  return {
    list: requestedList === undefined ? null : parseSymbolList(requestedList),
    query,
    symbol:
      hasText(requestedSymbol) && stockSymbolPattern.test(requestedSymbol) ? requestedSymbol : null,
    timeframe:
      stockTimeframes.find(function selected(timeframe) {
        return timeframe === requestedTimeframe;
      }) ?? defaultStockTimeframe,
  };
}

function parseSymbolList(list: string) {
  const symbols = list
    .split(",")
    .map(function normalizeSymbol(symbol) {
      return symbol.trim().toUpperCase();
    })
    .filter(function isValidSymbol(symbol) {
      return stockSymbolPattern.test(symbol);
    });
  return [...new Set(symbols)].slice(0, maximumWatchlistSymbols);
}
