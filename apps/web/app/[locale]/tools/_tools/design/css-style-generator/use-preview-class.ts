"use client";

import { useId } from "react";

export function usePreviewClass(prefix: string) {
  return `${prefix}-${useId().replaceAll(/[^\w-]/gu, "")}`;
}
