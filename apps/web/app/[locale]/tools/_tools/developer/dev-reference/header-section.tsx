import type * as React from "react";

import { Text } from "@workspace/ui/components/text";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { DevReferenceMessageKey } from "./dev-reference-messages";
import type { HeaderCategory } from "./http-headers";

import { headerCategories, httpHeaders } from "./http-headers";
import { ReferenceGroup } from "./reference-group";
import { matchesQuery } from "./reference-search";

interface HeaderSectionProps {
  readonly messages: ToolMessages<DevReferenceMessageKey>;
  readonly query: string;
}

const categoryLabelKeys: Readonly<Record<HeaderCategory, DevReferenceMessageKey>> = {
  request: "Request",
  response: "Response",
  caching: "Caching",
  security: "Security",
  cors: "CORS",
};

export function HeaderSection({ messages, query }: HeaderSectionProps) {
  return headerCategories.map(function renderCategory(category): React.JSX.Element | null {
    const headers = httpHeaders.filter(function isInCategory(header) {
      return (
        header.category === category &&
        matchesQuery(query, [
          header.name,
          header.description,
          messages[header.description],
          header.example,
        ])
      );
    });
    if (headers.length === 0) return null;
    return (
      <ReferenceGroup key={category} heading={messages[categoryLabelKeys[category]]}>
        {headers.map(function renderHeader(header) {
          return (
            <li key={header.name} className="flex flex-col gap-1">
              <Text as="span" family="mono" className="text-ios-body font-semibold text-ios-label">
                {header.name}
              </Text>
              <Text className="text-ios-subheadline text-ios-secondary-label">
                {messages[header.description]}
              </Text>
              <Text
                family="mono"
                aria-label={`${messages.Example}: ${header.example}`}
                className="rounded-ios-sm bg-ios-tertiary-fill px-2 py-1 text-ios-footnote break-all text-ios-label"
              >
                {header.example}
              </Text>
            </li>
          );
        })}
      </ReferenceGroup>
    );
  });
}
