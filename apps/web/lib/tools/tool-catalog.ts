import type { ToolCatalogEntry, ToolCategoryId } from "./tool-catalog-types";

import { calculatorsTools } from "./catalog/calculators";
import { dataTools } from "./catalog/data";
import { designTools } from "./catalog/design";
import { developerTools } from "./catalog/developer";
import { filesTools } from "./catalog/files";
import { imagesTools } from "./catalog/images";
import { mediaTools } from "./catalog/media";
import { pdfTools } from "./catalog/pdf";
import { securityTools } from "./catalog/security";
import { socialTools } from "./catalog/social";
import { textTools } from "./catalog/text";
import { utilitiesTools } from "./catalog/utilities";
import { toolCategoryIds } from "./tool-catalog-types";

/** Every tool, grouped by the category that owns it. */
export const toolCatalog: readonly ToolCatalogEntry[] = [
  ...imagesTools,
  ...pdfTools,
  ...mediaTools,
  ...dataTools,
  ...developerTools,
  ...textTools,
  ...designTools,
  ...filesTools,
  ...calculatorsTools,
  ...utilitiesTools,
  ...socialTools,
  ...securityTools,
];

/** The tools served by the `/tools/[slug]` route, as opposed to tools with their own route. */
export const routedTools = toolCatalog.filter(function hasNoOwnRoute(entry) {
  return entry.href === undefined;
});

export function findRoutedTool(slug: string) {
  return routedTools.find(function matchesSlug(entry) {
    return entry.slug === slug;
  });
}

function listCategoryTools(category: ToolCategoryId) {
  const ownTools = toolCatalog.filter(function belongsToCategory(entry) {
    return entry.category === category;
  });
  const borrowedTools = toolCatalog.filter(function isAlsoInCategory(entry) {
    return entry.alsoIn?.includes(category) ?? false;
  });
  return [...ownTools, ...borrowedTools];
}

export const toolCategoriesWithTools: readonly {
  category: ToolCategoryId;
  tools: readonly ToolCatalogEntry[];
}[] = toolCategoryIds.map(function listCategory(category) {
  return { category, tools: listCategoryTools(category) };
});

const toolsByCategory = new Map(
  toolCategoriesWithTools.map(function pairCategory({ category, tools }) {
    return [category, tools];
  }),
);

/** The tools a category lists: its own, then those it borrows from other categories. */
export function getCategoryTools(category: ToolCategoryId): readonly ToolCatalogEntry[] {
  return toolsByCategory.get(category) ?? [];
}
