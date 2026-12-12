"use client";

import type { Locale } from "@workspace/i18n";

import { createContext, use } from "react";

import type { ToolCategoryId } from "../../lib/tools/tool-catalog-types";

export interface IosAppSwitcherLabels {
  allTools: string;
  apps: string;
  back: string;
  cancelSearch: string;
  categories: Readonly<Record<ToolCategoryId, string>>;
  clearSearch: string;
  close: string;
  home: string;
  listening: string;
  locale: Locale;
  navigation: string;
  noResults: string;
  noResultsDescription: string;
  notes: string;
  open: string;
  podcasts: string;
  searchTools: string;
  stocks: string;
  sudoku: string;
  tools: string;
  trains: string;
}

interface IosAppSwitcherContextValue {
  labels: IosAppSwitcherLabels;
  openAppSwitcher: () => void;
  prepareAppSwitcher: () => void;
}

export const IosAppSwitcherContext = createContext<IosAppSwitcherContextValue | null>(null);

export function useIosAppSwitcher() {
  return use(IosAppSwitcherContext);
}
