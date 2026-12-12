import type * as React from "react";

import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { StockDetail, StockIdentity, StockQuote } from "./types";

import { labels } from "../../../test/stock-labels";
import { StockDashboard } from "./stock-dashboard";

const navigationMocks = vi.hoisted(function createNavigationMocks() {
  return {
    push: vi.fn<(href: string, options?: { readonly scroll?: boolean }) => void>(),
    refresh: vi.fn<() => void>(),
    replace: vi.fn<(href: string, options?: { readonly scroll?: boolean }) => void>(),
  };
});

vi.mock("next/navigation", function mockNavigation() {
  return { usePathname: () => "/stocks", useRouter: () => navigationMocks };
});

vi.mock("./haptics", function mockStockHaptics() {
  return { playStockHaptic: vi.fn<(pattern: "select" | "success" | "remove") => void>() };
});

const tesla = { symbol: "TSLA", name: "Tesla", exchange: "NASDAQ", currency: "USD" };

const appleQuote: StockQuote = {
  change: 2,
  changePercent: 1,
  currency: "USD",
  price: 202,
  sparkline: [200, 201, 202],
  symbol: "AAPL",
};

describe("StockDashboard", function () {
  beforeEach(function resetDashboard() {
    window.localStorage.clear();
    navigationMocks.push.mockClear();
    navigationMocks.refresh.mockClear();
    navigationMocks.replace.mockClear();
  });

  afterEach(function restoreTimers() {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("mirrors a saved watchlist into the URL so the server quotes it", async function () {
    window.localStorage.setItem("stocks-watchlist:v1", JSON.stringify([tesla]));
    await renderDashboard();
    expect(screen.getByRole("button", { name: /^TSLA/u })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^AAPL/u })).not.toBeInTheDocument();
    expect(navigationMocks.replace).toHaveBeenCalledWith("/stocks?list=TSLA", { scroll: false });
  });

  it("removes a stock from its row's menu and updates the URL", async function () {
    await renderDashboard();

    fireEvent.contextMenu(screen.getByRole("button", { name: /^AAPL/u }));
    await act(vi.dynamicImportSettled);
    fireEvent.click(await screen.findByRole("menuitem", { name: `${labels.remove} AAPL` }));

    expect(screen.queryByRole("button", { name: /^AAPL/u })).not.toBeInTheDocument();
    expect(readStoredWatchlist()).not.toContainEqual(expect.objectContaining({ symbol: "AAPL" }));
    expect(navigationMocks.replace).toHaveBeenCalledWith("/stocks?list=MSFT,NVDA,SPCX", {
      scroll: false,
    });
  });

  it("changes the open stock's timeframe and adds a stock from its sheet", async function () {
    await renderDashboard({
      detail: { stock: tesla, series: null },
      selectedSymbol: "TSLA",
    });

    await act(vi.dynamicImportSettled);
    fireEvent.click(await screen.findByRole("button", { name: "1W" }));
    expect(navigationMocks.replace).toHaveBeenCalledWith("/stocks?symbol=TSLA&timeframe=1W", {
      scroll: false,
    });

    fireEvent.click(screen.getByRole("button", { name: labels.addToWatchlist }));
    expect(readStoredWatchlist()).toContainEqual(tesla);
  });

  it("opens a search result chosen with the keyboard", async function () {
    await renderDashboard({ searchQuery: "tes", searchResults: [tesla] });
    const searchInput = screen.getByRole("combobox", { name: labels.search });

    fireEvent.keyDown(searchInput, { key: "ArrowDown" });
    fireEvent.keyDown(searchInput, { key: "Enter" });

    expect(searchInput).toHaveValue("");
    expect(navigationMocks.replace).toHaveBeenCalledWith("/stocks?symbol=TSLA", {
      scroll: false,
    });
  });
});

function readStoredWatchlist(): unknown {
  const storedValue = window.localStorage.getItem("stocks-watchlist:v1");
  if (storedValue === null) throw new Error("Expected a stored watchlist");
  return JSON.parse(storedValue) as unknown;
}

async function renderDashboard({
  detail = null,
  searchQuery = "",
  searchResults = [],
  selectedSymbol = null,
}: Readonly<{
  readonly detail?: StockDetail | null;
  readonly searchQuery?: string;
  readonly searchResults?: readonly StockIdentity[];
  readonly selectedSymbol?: string | null;
}> = {}) {
  await act(async function renderWithStreamedData() {
    const detailData = Promise.resolve(detail);
    const quoteData = Promise.resolve({ AAPL: appleQuote });
    const results = Promise.resolve(searchResults);
    render(
      (
        <StockDashboard
          detail={detailData}
          labels={labels}
          listParameter={null}
          locale="en-US"
          quotes={quoteData}
          searchQuery={searchQuery}
          searchResults={results}
          selectedSymbol={selectedSymbol}
          timeframe="1D"
        />
      ) satisfies React.JSX.Element,
    );
    await Promise.all([detailData, quoteData, results]);
  });
}
