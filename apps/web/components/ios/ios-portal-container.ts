"use client";

import { createContext, useContext } from "react";

export const IosPortalContainerContext = createContext<HTMLElement | null>(null);

export function useIosPortalContainer() {
  return useContext(IosPortalContainerContext) ?? undefined;
}
