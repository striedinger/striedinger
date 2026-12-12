import type { SitePath } from "../locale-path";

export const toolCategoryIds = [
  "images",
  "pdf",
  "media",
  "data",
  "developer",
  "text",
  "design",
  "files",
  "calculators",
  "utilities",
  "social",
  "security",
] as const;

export type ToolCategoryId = (typeof toolCategoryIds)[number];

export interface ToolCatalogEntry {
  alsoIn?: readonly ToolCategoryId[];
  category: ToolCategoryId;
  description: string;
  href?: SitePath;
  keywords: readonly string[];
  name: string;
  slug: string;
  width?: "regular" | "wide";
}

export function getToolHref(entry: ToolCatalogEntry): SitePath {
  return entry.href ?? `/tools/${entry.slug}`;
}
