"use client";

import { createContext, use } from "react";

import type { IosNavigationDirection } from "./ios-navigation-transition";

export interface IosNavigateOptions {
  readonly direction?: IosNavigationDirection | "none";
}

export interface IosRouter {
  readonly back: (fallbackHref: string) => void;
  readonly push: (href: string, options?: IosNavigateOptions) => void;
  readonly replace: (href: string, options?: IosNavigateOptions) => void;
}

export const IosNavigationContext = createContext<IosRouter | null>(null);

export function useIosRouter() {
  const router = use(IosNavigationContext);
  if (!router) throw new Error("useIosRouter must be used inside IosNavigationProvider.");
  return router;
}
