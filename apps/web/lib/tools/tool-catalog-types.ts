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
  readonly alsoIn?: readonly ToolCategoryId[];
  readonly category: ToolCategoryId;
  readonly description: string;
  readonly href?: SitePath;
  readonly keywords: readonly string[];
  readonly name: string;
  readonly slug: string;
  readonly width?: "regular" | "wide";
}

export function getToolHref(entry: ToolCatalogEntry): SitePath {
  return entry.href ?? `/tools/${entry.slug}`;
}
