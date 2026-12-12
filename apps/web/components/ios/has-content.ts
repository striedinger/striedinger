import type { ReactNode } from "react";

export function hasContent(node: ReactNode) {
  return node !== null && node !== undefined && node !== false && node !== "" && node !== 0;
}
