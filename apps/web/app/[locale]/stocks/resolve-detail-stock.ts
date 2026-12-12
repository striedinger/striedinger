import type { StockDetail, StockIdentity } from "./types";

export function resolveDetailStock(
  detail: StockDetail | null | undefined,
  knownStock: StockIdentity,
): StockIdentity {
  return detail?.stock.symbol === knownStock.symbol ? detail.stock : knownStock;
}
