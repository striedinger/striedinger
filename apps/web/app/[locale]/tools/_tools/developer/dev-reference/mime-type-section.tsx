import type * as React from "react";

import { Text } from "@workspace/ui/components/text";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { DevReferenceMessageKey } from "./dev-reference-messages";

import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { mimeTypes, searchMimeTypes } from "./mime-types";
import { ReferenceGroup } from "./reference-group";

interface MimeTypeSectionProps {
  readonly messages: ToolMessages<DevReferenceMessageKey>;
  readonly query: string;
}

const maximumShownTypes = 200;

export function MimeTypeSection({
  messages,
  query,
}: MimeTypeSectionProps): React.JSX.Element | null {
  const matches = query.trim() ? searchMimeTypes(query) : mimeTypes;
  if (matches.length === 0) return null;
  return (
    <>
      <ReferenceGroup heading={`${messages.Extension} → ${messages.Type}`}>
        {matches.slice(0, maximumShownTypes).map(function renderType([extension, type]) {
          return (
            <li
              key={`${extension}:${type}`}
              className="flex items-baseline justify-between gap-4 font-mono"
            >
              <Text as="span" family="mono" className="shrink-0 text-ios-body text-ios-label">
                .{extension}
              </Text>
              <Text
                as="span"
                family="mono"
                className="min-w-0 text-right text-ios-subheadline break-all text-ios-secondary-label"
              >
                {type}
              </Text>
            </li>
          );
        })}
      </ReferenceGroup>
      {matches.length > maximumShownTypes ? (
        <Text className="px-5 text-ios-footnote text-ios-secondary-label">
          {formatMessage(
            messages["Showing the first {count} matches. Search to narrow the list."],
            {
              count: maximumShownTypes,
            },
          )}
        </Text>
      ) : null}
    </>
  );
}
