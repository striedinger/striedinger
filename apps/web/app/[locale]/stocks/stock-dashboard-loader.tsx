import type { Locale } from "@workspace/i18n";
import type * as React from "react";
import type { ComponentProps, ReactElement } from "react";

import { headers } from "next/headers";

import type {
  StockDetail,
  StockIdentity,
  StockQuote,
  StockSeries,
  StocksLabels,
  StockTimeframe,
} from "./types";

import { getClientIdentifier } from "../../../lib/client-identifier";
import { isRateLimited } from "../../../lib/rate-limit";
import { getStockSeries, searchStockSymbols } from "../../../lib/stocks/market-data";
import { hasText } from "../../../lib/values";
import { StockDashboard } from "./stock-dashboard";
import { defaultStocks, featuredStocks } from "./stock-defaults";
import { getStockPageState } from "./stock-page-state";

interface StockDashboardLoaderProps {
  readonly labels: StocksLabels;
  readonly locale: Locale;
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const maximumQuotedSymbols = 20;
const sparklinePointCount = 40;

export async function StockDashboardLoader({
  labels,
  locale,
  searchParams,
}: StockDashboardLoaderProps): Promise<ReactElement<ComponentProps<typeof StockDashboard>>> {
  const { list, query, symbol, timeframe } = getStockPageState(await searchParams);
  const checkRateLimit = createSharedLinkRateLimitCheck();
  const quotedSymbols = (
    list ??
    defaultStocks.map(function mapGetSymbol(entryValue) {
      return getSymbol(entryValue);
    })
  ).slice(0, maximumQuotedSymbols);
  const quotesPromise = loadQuotes(quotedSymbols, checkRateLimit);
  const detailPromise = hasText(symbol)
    ? loadDetail(symbol, timeframe, checkRateLimit)
    : Promise.resolve<StockDetail | null>(null);
  const searchResultsPromise = query
    ? loadSearchResults(query)
    : Promise.resolve<StockIdentity[]>([]);
  return (
    <StockDashboard
      detail={detailPromise}
      labels={labels}
      listParameter={list?.join(",") ?? null}
      locale={locale}
      quotes={quotesPromise}
      searchQuery={query}
      searchResults={searchResultsPromise}
      selectedSymbol={symbol}
      timeframe={timeframe}
    />
  ) satisfies React.JSX.Element;
}

async function loadSearchResults(query: string): Promise<StockIdentity[]> {
  const isLimited = await isRateLimited({
    identifier: await getClientIdentifier(),
    maximumRequests: 30,
    scope: "stocks-search",
    windowMilliseconds: 60_000,
  });
  if (isLimited) return [];
  return searchStockSymbols(query).catch(function useEmptySearchResults() {
    return [];
  });
}

async function loadQuotes(
  symbols: readonly string[],
  checkRateLimit: () => Promise<boolean>,
): Promise<Record<string, StockQuote>> {
  const isLimited = symbols.every(function everyIsFeaturedSymbol(entryValue) {
    return isFeaturedSymbol(entryValue);
  })
    ? false
    : await checkRateLimit();
  const quotes = await Promise.all(
    symbols.map(function loadQuote(symbol) {
      if (isLimited && !isFeaturedSymbol(symbol)) return Promise.resolve(null);
      return loadSeries({ currency: "", exchange: "", name: symbol, symbol }, "1D").then(
        function summarizeSeries(series) {
          return series ? createQuote(series) : null;
        },
      );
    }),
  );
  return Object.fromEntries(
    quotes.flatMap(function keepQuote(quote) {
      return quote ? [[quote.symbol, quote]] : [];
    }),
  );
}

function createQuote(series: StockSeries): StockQuote | null {
  const firstPoint = series.points[0];
  const lastPoint = series.points.at(-1);
  if (!firstPoint || !lastPoint) return null;
  const change = lastPoint.close - firstPoint.open;
  return {
    change,
    changePercent: firstPoint.open === 0 ? 0 : (change / firstPoint.open) * 100,
    currency: series.identity.currency,
    price: lastPoint.close,
    sparkline: thinCloses(series, sparklinePointCount),
    symbol: series.identity.symbol,
  };
}

function thinCloses(series: StockSeries, count: number) {
  const { points } = series;
  const step = Math.max(1, (points.length - 1) / (count - 1));
  const closes: number[] = [];
  for (let position = 0; position < points.length - 1; position += step) {
    const point = points[Math.round(position)];
    if (point !== undefined) closes.push(point.close);
  }
  const lastPoint = points.at(-1);
  if (lastPoint !== undefined) closes.push(lastPoint.close);
  return closes.map(function roundClose(close) {
    return Math.round(close * 100) / 100;
  });
}

async function loadDetail(
  symbol: string,
  timeframe: StockTimeframe,
  checkRateLimit: () => Promise<boolean>,
): Promise<StockDetail | null> {
  const featuredStock = featuredStocks.find(function matchesFeaturedSymbol(stock) {
    return stock.symbol === symbol;
  });
  if (featuredStock) {
    return { stock: featuredStock, series: await loadSeries(featuredStock, timeframe) };
  }
  if (await checkRateLimit()) return null;
  const [matches, series] = await Promise.all([
    searchStockSymbols(symbol).catch(function useNoMatches() {
      return [];
    }),
    loadSeries({ currency: "", exchange: "", name: symbol, symbol }, timeframe),
  ]);
  const match = matches.find(function matchesSharedSymbol(stock) {
    return stock.symbol === symbol;
  });
  if (!match) return null;
  return {
    stock: match,
    series: series && { ...series, identity: { ...series.identity, name: match.name } },
  };
}

function loadSeries(stock: StockIdentity, timeframe: StockTimeframe) {
  return getStockSeries(stock, timeframe).catch(function useUnavailableSeries() {
    return null;
  });
}

function getSymbol(stock: StockIdentity) {
  return stock.symbol;
}

function isFeaturedSymbol(symbol: string) {
  return featuredStocks.some(function matchesFeaturedSymbol(stock) {
    return stock.symbol === symbol;
  });
}

function createSharedLinkRateLimitCheck() {
  let check: Promise<boolean> | undefined;
  return function checkSharedLinkRateLimit() {
    check ??= isSharedLinkRateLimited();
    return check;
  };
}

async function isSharedLinkRateLimited() {
  const isNavigation = (await headers()).get("rsc") === "1";
  return isRateLimited({
    identifier: await getClientIdentifier(),
    maximumRequests: isNavigation ? 60 : 20,
    scope: isNavigation ? "stocks-navigation" : "stocks-shared-link",
    windowMilliseconds: 60_000,
  });
}
