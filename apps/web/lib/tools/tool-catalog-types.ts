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

/** One tool in the directory that the app switcher and the tools index list. */
export interface ToolCatalogEntry {
  /** Other categories whose lists also show this tool. */
  alsoIn?: readonly ToolCategoryId[];
  category: ToolCategoryId;
  /** English source text of a one-line summary, translated by the category's directory. */
  description: string;
  /** The path of a tool that has its own route, such as `/image`. New tools omit it. */
  href?: SitePath;
  /** English search terms, including the names of tools merged into this one. */
  keywords: readonly string[];
  /** English source text of the tool's name, translated by the category's directory. */
  name: string;
  /** The URL segment under `/tools`, unique across every category. */
  slug: string;
  /** The content column's width on wide screens. Defaults to `regular`. */
  width?: "regular" | "wide";
}

export function getToolHref(entry: ToolCatalogEntry): SitePath {
  return entry.href ?? `/tools/${entry.slug}`;
}
