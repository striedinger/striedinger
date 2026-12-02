"use client";

import { ChevronRightIcon } from "@workspace/icons/chevron-right-icon";
import { Text } from "@workspace/ui/components/text";
import { use } from "react";

import type { ToolCategoryId } from "../../lib/tools/tool-catalog-types";

import { searchTools } from "../../lib/tools/search-tools";
import { getCategoryTools, toolCatalog } from "../../lib/tools/tool-catalog";
import { getToolHref } from "../../lib/tools/tool-catalog-types";
import { toolCategoryAppearances } from "../../lib/tools/tool-categories";
import { IosAppIcon } from "./ios-app-icon";
import { IosIntentPrefetchLink } from "./ios-intent-prefetch-link";

interface IosAppSwitcherToolListProps {
  /** Lists one category's tools; ignored while there is a query. */
  category: ToolCategoryId | null;
  currentHref: string;
  directoryPromise: Promise<Readonly<Record<string, string>>>;
  labels: { noResults: string; noResultsDescription: string };
  onNavigate: () => void;
  query: string;
}

const maximumSearchResults = 40;

/** The tool rows of a category submenu, or the tools matching a search, with translated names. */
export function IosAppSwitcherToolList({
  category,
  currentHref,
  directoryPromise,
  labels,
  onNavigate,
  query,
}: IosAppSwitcherToolListProps) {
  const directory = use(directoryPromise);
  const isSearching = query.trim().length > 0;
  const tools = isSearching
    ? searchTools(toolCatalog, query, directory).slice(0, maximumSearchResults)
    : category
      ? getCategoryTools(category)
      : [];

  if (isSearching && tools.length === 0) {
    return (
      <div className="flex flex-col items-center gap-1 px-6 py-10 text-center" aria-live="polite">
        <Text className="text-ios-title3 font-bold text-ios-label">{labels.noResults}</Text>
        <Text className="text-ios-subheadline text-ios-secondary-label">
          {labels.noResultsDescription}
        </Text>
      </div>
    );
  }

  return (
    <ul className="m-0 list-none overflow-hidden rounded-ios-2xl bg-ios-tertiary-background p-0">
      {tools.map(function renderTool(entry) {
        const href = getToolHref(entry);
        const appearance = toolCategoryAppearances[entry.category];
        return (
          <li
            key={entry.slug}
            className="relative not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-14.25 not-last:after:h-px not-last:after:scale-y-50 not-last:after:bg-ios-separator"
          >
            <IosIntentPrefetchLink
              href={href}
              aria-current={href === currentHref ? "page" : undefined}
              className="flex min-h-11 items-center gap-4 py-1.75 pr-4 pl-4 text-ios-body text-ios-label outline-none select-none focus-visible:bg-ios-fill active:bg-ios-grouped-cell-pressed aria-current:font-semibold"
              onClick={onNavigate}
            >
              <IosAppIcon size="settings" backgroundClassName={appearance.background}>
                {appearance.icon}
              </IosAppIcon>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate">{directory[entry.name] ?? entry.name}</span>
                <span className="truncate text-ios-footnote text-ios-secondary-label">
                  {directory[entry.description] ?? entry.description}
                </span>
              </span>
              <ChevronRightIcon
                aria-hidden="true"
                className="size-3.5 shrink-0 text-ios-tertiary-label"
                strokeWidth={3}
              />
            </IosIntentPrefetchLink>
          </li>
        );
      })}
    </ul>
  );
}
