"use client";
import type * as React from "react";

import { ChevronRightIcon } from "@workspace/icons/chevron-right-icon";
import { Text } from "@workspace/ui/components/text";
import { useDeferredValue, useState } from "react";

import type { ToolCategoryId } from "../../../lib/tools/tool-catalog-types";
import type { ReadonlyValue } from "../../../lib/values";

import { IosAppIcon } from "../../../components/ios/ios-app-icon";
import { IosIntentPrefetchLink } from "../../../components/ios/ios-intent-prefetch-link";
import { IosSearchField } from "../../../components/ios/ios-search-field";
import { toolCategoryAppearances } from "../../../lib/tools/tool-categories";

interface DirectoryTool {
  readonly category: ToolCategoryId;
  readonly description: string;
  readonly href: string;
  readonly keywords: string;
  readonly name: string;
  readonly slug: string;
}

interface ToolsDirectoryProps {
  readonly description: string;
  readonly labels: {
    readonly cancelSearch: string;
    readonly clearSearch: string;
    readonly noResults: string;
    readonly noResultsDescription: string;
    readonly searchTools: string;
  };
  readonly sections: readonly {
    readonly category: ToolCategoryId;
    readonly name: string;
    readonly tools: readonly DirectoryTool[];
  }[];
}

function normalize(text: string) {
  return text.normalize("NFKD").replaceAll(/\p{M}/gu, "").toLocaleLowerCase();
}

export function ToolsDirectory({
  description,
  labels,
  sections,
}: ToolsDirectoryProps): React.JSX.Element {
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const terms = normalize(deferredQuery).split(/\s+/u).filter(Boolean);
  const searchTextBySlug = new Map(
    sections.flatMap(function indexSection(section) {
      return section.tools.map(function indexTool(tool) {
        return [tool.slug, normalize(`${tool.name} ${tool.description} ${tool.keywords}`)] as const;
      });
    }),
  );
  const visibleSections = sections
    .map(function filterSection(section) {
      return {
        ...section,
        tools:
          terms.length === 0
            ? section.tools
            : section.tools.filter(function matchesQuery(tool) {
                const haystack = searchTextBySlug.get(tool.slug) ?? "";
                return terms.every(function containsTerm(term) {
                  return haystack.includes(term);
                });
              }),
      };
    })
    .filter(function hasTools(section: { readonly tools: readonly unknown[] }) {
      return section.tools.length > 0;
    });

  return (
    <div className="flex flex-col gap-6">
      <Text className="px-1 text-ios-subheadline text-ios-secondary-label">{description}</Text>
      <IosSearchField
        aria-label={labels.searchTools}
        placeholder={labels.searchTools}
        cancelLabel={labels.cancelSearch}
        clearLabel={labels.clearSearch}
        value={query}
        onValueChange={setQuery}
      />
      {visibleSections.length === 0 ? (
        <div className="flex flex-col items-center gap-1 px-6 py-10 text-center" aria-live="polite">
          <Text className="text-ios-title3 font-bold text-ios-label">{labels.noResults}</Text>
          <Text className="text-ios-subheadline text-ios-secondary-label">
            {labels.noResultsDescription}
          </Text>
        </div>
      ) : null}
      {visibleSections.map(function renderSection<
        SectionType extends (typeof visibleSections)[number],
      >(section: ReadonlyValue<SectionType>) {
        const headingId = `tools-${section.category}`;
        return (
          <section key={section.category} aria-labelledby={headingId} className="flex flex-col">
            <Text
              as="h2"
              id={headingId}
              className="px-4 pb-2 text-ios-title3 font-bold tracking-[-0.45px] text-ios-label"
            >
              {section.name}
            </Text>
            <ul className="m-0 list-none overflow-hidden rounded-ios-xl bg-ios-grouped-cell p-0">
              {section.tools.map(function renderTool(tool) {
                const appearance = toolCategoryAppearances[tool.category];
                return (
                  <li
                    key={tool.slug}
                    className="relative not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-15 not-last:after:h-px not-last:after:scale-y-50 not-last:after:bg-ios-separator"
                  >
                    <IosIntentPrefetchLink
                      href={tool.href}
                      className="flex min-h-15 items-center gap-4 py-2.5 pr-4 pl-4 outline-none select-none focus-visible:bg-ios-fill active:bg-ios-grouped-cell-pressed"
                    >
                      <IosAppIcon size="settings" backgroundClassName={appearance.background}>
                        {appearance.icon}
                      </IosAppIcon>
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <Text as="span" className="truncate text-ios-body text-ios-label">
                          {tool.name}
                        </Text>
                        <Text
                          as="span"
                          className="line-clamp-2 text-ios-footnote text-ios-secondary-label"
                        >
                          {tool.description}
                        </Text>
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
          </section>
        );
      })}
    </div>
  );
}
