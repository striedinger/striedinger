"use client";

import type { Locale } from "@workspace/i18n";

import { createContext, use } from "react";

import type { ToolCategoryId } from "../../lib/tools/tool-catalog-types";

export interface IosAppSwitcherLabels {
  readonly allTools: string;
  readonly apps: string;
  readonly back: string;
  readonly cancelSearch: string;
  readonly categories: Readonly<Record<ToolCategoryId, string>>;
  readonly clearSearch: string;
  readonly close: string;
  readonly home: string;
  readonly listening: string;
  readonly locale: Locale;
  readonly navigation: string;
  readonly noResults: string;
  readonly noResultsDescription: string;
  readonly notes: string;
  readonly open: string;
  readonly podcasts: string;
  readonly searchTools: string;
  readonly stocks: string;
  readonly sudoku: string;
  readonly tools: string;
  readonly trains: string;
}

interface IosAppSwitcherContextValue {
  readonly labels: IosAppSwitcherLabels;
  readonly openAppSwitcher: () => void;
  readonly prepareAppSwitcher: () => void;
}

export const IosAppSwitcherContext = createContext<IosAppSwitcherContextValue | null>(null);

export function useIosAppSwitcher() {
  return use(IosAppSwitcherContext);
}
