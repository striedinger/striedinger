import type * as React from "react";

import { Text } from "@workspace/ui/components/text";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { DevReferenceMessageKey } from "./dev-reference-messages";

import { httpStatusClasses, httpStatuses } from "./http-statuses";
import { ReferenceGroup } from "./reference-group";
import { matchesQuery } from "./reference-search";

interface StatusCodeSectionProps {
  readonly messages: ToolMessages<DevReferenceMessageKey>;
  readonly query: string;
}

const badgeClassName =
  "rounded-full bg-ios-fill px-2 py-0.5 text-ios-caption1 font-medium text-ios-secondary-label";

export function StatusCodeSection({ messages, query }: StatusCodeSectionProps) {
  return httpStatusClasses.map(function renderClass(statusClass): React.JSX.Element | null {
    const statuses = httpStatuses.filter(function isInClass(status) {
      return (
        Math.floor(status.code / 100) === statusClass.digit &&
        matchesQuery(query, [
          String(status.code),
          status.phrase,
          status.description,
          messages[status.description],
        ])
      );
    });
    if (statuses.length === 0) return null;
    return (
      <ReferenceGroup
        key={statusClass.digit}
        heading={`${statusClass.digit}xx · ${messages[statusClass.label]}`}
      >
        {statuses.map(function renderStatus(status) {
          return (
            <li key={status.code} className="flex flex-col gap-1">
              <span className="flex flex-wrap items-baseline gap-x-2">
                <Text
                  as="span"
                  family="mono"
                  className="text-ios-body font-semibold text-ios-label"
                >
                  {status.code}
                </Text>
                <Text as="span" className="text-ios-body text-ios-label">
                  {status.phrase}
                </Text>
              </span>
              <Text className="text-ios-subheadline text-ios-secondary-label">
                {messages[status.description]}
              </Text>
              {"retryable" in status || "cacheable" in status ? (
                <span className="flex flex-wrap gap-1.5 pt-0.5">
                  {"retryable" in status ? (
                    <span className={badgeClassName}>{messages.Retryable}</span>
                  ) : null}
                  {"cacheable" in status ? (
                    <span className={badgeClassName}>{messages["Cacheable by default"]}</span>
                  ) : null}
                </span>
              ) : null}
            </li>
          );
        })}
      </ReferenceGroup>
    );
  });
}
