import type { StockTimeframe } from "./types";

import { hasText } from "../../../lib/values";
import { defaultStockTimeframe } from "./stock-page-state";

export interface StocksUrlState {
  readonly list: string | null;
  readonly query: string;
  readonly symbol: string | null;
  readonly timeframe: StockTimeframe;
}

export function createStocksHref(pathname: string, state: StocksUrlState) {
  const parameters = new URLSearchParams();
  if (state.list !== null) parameters.set("list", state.list);
  if (hasText(state.symbol)) parameters.set("symbol", state.symbol);
  if (state.timeframe !== defaultStockTimeframe) parameters.set("timeframe", state.timeframe);
  if (state.query) parameters.set("q", state.query);
  const search = parameters.toString().replaceAll("%2C", ",");
  return search ? `${pathname}?${search}` : pathname;
}
