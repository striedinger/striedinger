import type { ComponentProps } from "react";

import { beforeEach, describe, expect, it, vi } from "vitest";

import type { StockIdentity, StockSeries, StocksLabels } from "./types";

import { StockDashboard } from "./stock-dashboard";
import { StockDashboardLoader } from "./stock-dashboard-loader";

const data = vi.hoisted(function createDataMocks() {
  return {
    searchStockSymbols: vi.fn<(query: string) => Promise<StockIdentity[]>>(),
    getStockSeries: vi.fn<(stock: StockIdentity) => Promise<StockSeries>>(),
  };
});
const request = vi.hoisted(function createRequestMocks() {
  return {
    headers: new Headers(),
    limitedScopes: new Set<string>(),
    isRateLimited: vi.fn<(options: { scope: string }) => Promise<boolean>>(),
  };
});
vi.mock("../../../lib/stocks/market-data", function mockData() {
  return data;
});
vi.mock("next/headers", function mockHeaders() {
  return {
    headers() {
      return Promise.resolve(request.headers);
    },
  };
});
vi.mock("../../../lib/client-identifier", function mockClientIdentifier() {
  return {
    getClientIdentifier() {
      return Promise.resolve("203.0.113.7");
    },
  };
});
vi.mock("../../../lib/rate-limit", function mockRateLimit() {
  return { isRateLimited: request.isRateLimited };
});

beforeEach(function resetRequest() {
  vi.clearAllMocks();
  request.headers = new Headers();
  request.limitedScopes.clear();
  request.isRateLimited.mockImplementation(function checkScope({ scope }) {
    return Promise.resolve(request.limitedScopes.has(scope));
  });
  data.searchStockSymbols.mockResolvedValue([]);
  data.getStockSeries.mockRejectedValue(new Error("Market data unavailable"));
});

function loadDashboard(searchParams: Record<string, string>) {
  return StockDashboardLoader({
    labels: {} as StocksLabels,
    locale: "en",
    searchParams: Promise.resolve(searchParams),
  });
}

function readDashboardProps(dashboard: Awaited<ReturnType<typeof loadDashboard>>) {
  return dashboard.props as ComponentProps<typeof StockDashboard>;
}

function readQuotedSymbols() {
  return data.getStockSeries.mock.calls.map(function readSymbol([stock]) {
    return stock.symbol;
  });
}

describe("stock dashboard loading", function () {
  it("quotes the watchlist in the URL without waiting for search suggestions", async function () {
    const suggestions = Promise.withResolvers<StockIdentity[]>();
    data.searchStockSymbols.mockReturnValue(suggestions.promise);
    const dashboard = await loadDashboard({ list: "MSFT,NVDA", q: "Tesla" });
    try {
      expect(readQuotedSymbols()).toEqual(["MSFT", "NVDA"]);
      await expect(readDashboardProps(dashboard).quotes).resolves.toEqual({});
    } finally {
      suggestions.resolve([]);
    }
  });

  it("limits symbols outside the built-in set when a shared link is opened", async function () {
    request.limitedScopes.add("stocks-shared-link");
    const dashboard = await loadDashboard({ list: "ZZZZ,AAPL" });
    await readDashboardProps(dashboard).quotes;
    expect(readQuotedSymbols()).toEqual(["AAPL"]);
  });
});
