"use client";

import { use } from "react";

import type { StockDetail, StockIdentity } from "./types";

import { resolveDetailStock } from "./resolve-detail-stock";

interface StockDetailNameProps {
  readonly detail: Promise<StockDetail | null> | null;
  readonly stock: StockIdentity;
}

export function StockDetailName({ detail, stock }: StockDetailNameProps) {
  return resolveDetailStock(detail ? use(detail) : undefined, stock).name;
}
