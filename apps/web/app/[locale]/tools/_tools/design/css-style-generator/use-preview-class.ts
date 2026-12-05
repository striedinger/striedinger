"use client";

import { useId } from "react";

/** A class name unique to this preview, so its generated rules apply to it alone. */
export function usePreviewClass(prefix: string) {
  return `${prefix}-${useId().replaceAll(/[^\w-]/g, "")}`;
}
