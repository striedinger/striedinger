import { cacheLife, cacheTag } from "next/cache";
import { z } from "zod";
import "server-only";

import type {
  StockIdentity,
  StockPoint,
  StockSeries,
  StockTimeframe,
} from "../../app/[locale]/stocks/types";

import { featuredStocks } from "../../app/[locale]/stocks/stock-defaults";
import { stockTimeframeFreshnessSeconds } from "../../app/[locale]/stocks/types";
import { hasText } from "../values";
import { getLatestTradingDayPoints } from "./stock-series";

const twelveDataBaseUrl = "https://api.twelvedata.com";
const supportedSymbolPattern = /^[A-Z0-9.:-]{1,20}$/u;

const timeframeRequests: Record<
  StockTimeframe,
  { readonly interval: string; readonly outputsize: number; readonly demoPoints: number }
> = {
  "1D": { interval: "5min", outputsize: 78, demoPoints: 78 },
  "1W": { interval: "30min", outputsize: 70, demoPoints: 70 },
  "1M": { interval: "2h", outputsize: 90, demoPoints: 90 },
  "3M": { interval: "1day", outputsize: 90, demoPoints: 90 },
  "1Y": { interval: "1day", outputsize: 260, demoPoints: 260 },
  "5Y": {
    interval: "1week",
    outputsize: 260,
    demoPoints: 260,
  },
  MAX: {
    interval: "1month",
    outputsize: 600,
    demoPoints: 360,
  },
};

const optionalText = z
  .string()
  .nullish()
  .transform(function optionalString(value) {
    return value ?? undefined;
  });
const searchResponse = z.object({
  data: z
    .array(
      z.object({
        currency: optionalText,
        exchange: optionalText,
        instrument_name: optionalText,
        symbol: optionalText,
      }),
    )
    .optional(),
  status: optionalText,
});
const seriesResponse = z.object({
  code: z.number().optional(),
  message: optionalText,
  meta: z
    .object({ currency: optionalText, exchange: optionalText, symbol: optionalText })
    .optional(),
  values: z
    .array(
      z.object({
        close: optionalText,
        datetime: optionalText,
        high: optionalText,
        low: optionalText,
        open: optionalText,
        volume: optionalText,
      }),
    )
    .optional(),
});
export function searchStockSymbols(query: string): Promise<StockIdentity[]> {
  const normalizedQuery = query.trim().toUpperCase().slice(0, 40);
  if (normalizedQuery.length === 0) return Promise.resolve([]);
  return loadStockSymbols({ query: normalizedQuery });
}

async function loadStockSymbols({
  query: normalizedQuery,
}: {
  readonly query: string;
}): Promise<StockIdentity[]> {
  "use cache";
  cacheLife({ stale: 3_600, revalidate: 86_400, expire: 604_800 });
  cacheTag("stock-search", `stock-search:${normalizedQuery}`);

  const localMatches = featuredStocks.filter(function matchesFeaturedStock(stock) {
    return (
      stock.symbol.includes(normalizedQuery) || stock.name.toUpperCase().includes(normalizedQuery)
    );
  });
  const apiKey = process.env.TWELVE_DATA_API_KEY;
  if (!hasText(apiKey)) return localMatches.slice(0, 8);

  const url = new URL("/symbol_search", twelveDataBaseUrl);
  url.searchParams.set("symbol", normalizedQuery);
  url.searchParams.set("outputsize", "8");

  try {
    const response = await fetchTwelveData(url, apiKey, 4_000);
    if (!response.ok) return fallBackToLocalMatches(localMatches);
    const payload = searchResponse.parse(await response.json());
    if (payload.status === "error" || !Array.isArray(payload.data)) {
      return fallBackToLocalMatches(localMatches);
    }
    const remoteMatches = payload.data.flatMap(function parseSearchResult(item) {
      const symbol = item.symbol?.trim().toUpperCase();
      if (!hasText(symbol) || !supportedSymbolPattern.test(symbol)) return [];
      return [
        {
          symbol,
          name: textOrFallback(item.instrument_name?.trim(), symbol),
          exchange: textOrFallback(item.exchange?.trim(), "Market"),
          currency: textOrFallback(item.currency?.trim(), "USD"),
        },
      ];
    });
    return uniqueStocks([...localMatches, ...remoteMatches]).slice(0, 8);
  } catch {
    return fallBackToLocalMatches(localMatches);
  }
}

function fallBackToLocalMatches(localMatches: readonly StockIdentity[]) {
  cacheLife({ stale: 30, revalidate: 60, expire: 300 });
  return localMatches.slice(0, 8);
}

export async function getStockSeries(
  identity: StockIdentity,
  timeframe: StockTimeframe,
): Promise<StockSeries> {
  const normalizedIdentity = validateIdentity(identity);
  const { currency, exchange, isDemo, points } = await loadStockSeries(
    normalizedIdentity.symbol,
    timeframe,
  );
  return {
    identity: {
      ...normalizedIdentity,
      currency: textOrFallback(currency, normalizedIdentity.currency),
      exchange: textOrFallback(exchange, normalizedIdentity.exchange),
    },
    timeframe,
    points,
    isDemo,
  };
}

async function loadStockSeries(
  symbol: string,
  timeframe: StockTimeframe,
): Promise<{
  readonly currency?: string | undefined;
  readonly exchange?: string | undefined;
  readonly isDemo: boolean;
  readonly points: readonly StockPoint[];
}> {
  "use cache";
  const freshnessSeconds = stockTimeframeFreshnessSeconds[timeframe];
  cacheLife({
    stale: Math.min(freshnessSeconds, 300),
    revalidate: freshnessSeconds,
    expire: Math.max(freshnessSeconds * 4, 300),
  });
  cacheTag("stock-series", `stock-series:${symbol}:${timeframe}`);

  const apiKey = process.env.TWELVE_DATA_API_KEY;
  if (!hasText(apiKey)) {
    const demo = createDemoSeries({ symbol, name: symbol, exchange: "", currency: "" }, timeframe);
    return { isDemo: true, points: demo.points };
  }

  const request = timeframeRequests[timeframe];
  const url = new URL("/time_series", twelveDataBaseUrl);
  url.searchParams.set("symbol", symbol);
  url.searchParams.set("interval", request.interval);
  url.searchParams.set("outputsize", String(request.outputsize));
  url.searchParams.set("order", "asc");

  const response = await fetchTwelveData(url, apiKey, 6_000);
  if (!response.ok) throw new Error("Market data request failed");
  const payload = seriesResponse.parse(await response.json());
  const parsedPoints = (payload.values ?? []).flatMap(function flatMapParsePoint(entryValue) {
    return parsePoint(entryValue);
  });
  const points = timeframe === "1D" ? getLatestTradingDayPoints(parsedPoints) : parsedPoints;
  if (points.length === 0) throw new Error(payload.message ?? "Market data unavailable");

  return {
    currency: payload.meta?.currency,
    exchange: payload.meta?.exchange,
    isDemo: false,
    points,
  };
}

function fetchTwelveData(url: Readonly<URL>, apiKey: string, timeoutMilliseconds: number) {
  return fetch(url, {
    headers: { Authorization: `apikey ${apiKey}` },
    signal: AbortSignal.timeout(timeoutMilliseconds),
  });
}

function parsePoint(
  value: NonNullable<z.infer<typeof seriesResponse>["values"]>[number],
): StockPoint[] {
  const close = Number(value.close);
  const high = Number(value.high);
  const low = Number(value.low);
  const open = Number(value.open);
  const volume = Number(value.volume ?? 0);
  if (
    !hasText(value.datetime) ||
    ![close, high, low, open, volume].every(function isFiniteValue(number) {
      return Number.isFinite(number);
    })
  ) {
    return [];
  }
  return [{ date: value.datetime, close, high, low, open, volume }];
}

function validateIdentity(identity: StockIdentity): StockIdentity {
  const symbol = identity.symbol.trim().toUpperCase();
  if (!supportedSymbolPattern.test(symbol)) throw new Error("Invalid stock symbol");
  return {
    symbol,
    name: identity.name.trim().slice(0, 100) || symbol,
    exchange: identity.exchange.trim().slice(0, 40) || "Market",
    currency: identity.currency.trim().slice(0, 10) || "USD",
  };
}

function textOrFallback(value: string | undefined, fallback: string): string {
  return value === undefined || value === "" ? fallback : value;
}

function uniqueStocks(stocks: readonly StockIdentity[]) {
  const seen = new Set<string>();
  return stocks.filter(function keepFirstSymbol(stock) {
    if (seen.has(stock.symbol)) return false;
    seen.add(stock.symbol);
    return true;
  });
}

function createDemoSeries(identity: StockIdentity, timeframe: StockTimeframe): StockSeries {
  const { demoPoints } = timeframeRequests[timeframe];
  const seed = Array.from(identity.symbol).reduce(function hashSymbol(total, character) {
    return total + (character.codePointAt(0) ?? 0);
  }, 0);
  const basePrice = 70 + (seed % 210);
  const points = Array.from({ length: demoPoints }, function createPoint(_, index) {
    const trend = index * (0.03 + (seed % 7) / 100);
    const wave = Math.sin(index / 7 + seed) * 3.2 + Math.sin(index / 19) * 4.8;
    const close = basePrice + trend + wave;
    const open = close - Math.sin(index * 1.7) * 1.1;
    const high = Math.max(open, close) + 0.5 + Math.abs(Math.sin(index)) * 1.2;
    const low = Math.min(open, close) - 0.5 - Math.abs(Math.cos(index)) * 1.2;
    return {
      date: demoDate(timeframe, index, demoPoints),
      open,
      high,
      low,
      close,
      volume: Math.round(18_000_000 + Math.abs(Math.sin(index / 3)) * 42_000_000),
    };
  });
  return { identity, timeframe, points, isDemo: true };
}

function demoDate(timeframe: StockTimeframe, index: number, length: number) {
  const end = new Date();
  const steps: Record<StockTimeframe, number> = {
    "1D": 5 * 60_000,
    "1W": 30 * 60_000,
    "1M": 2 * 60 * 60_000,
    "3M": 24 * 60 * 60_000,
    "1Y": 24 * 60 * 60_000,
    "5Y": 7 * 24 * 60 * 60_000,
    MAX: 30 * 24 * 60 * 60_000,
  };
  return new Date(end.getTime() - (length - 1 - index) * steps[timeframe]).toISOString();
}
