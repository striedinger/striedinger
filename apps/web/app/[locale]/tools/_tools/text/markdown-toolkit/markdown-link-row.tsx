import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";

import { hasText } from "../../../../../../lib/values";

interface MarkdownLinkRowProps {
  readonly detail: string;
  readonly issue: string | undefined;
  readonly tone: "error" | "warning";
  readonly title: string;
  readonly url: string;
}

export function MarkdownLinkRow({
  detail,
  issue,
  tone,
  title,
  url,
}: MarkdownLinkRowProps): React.JSX.Element {
  return (
    <li className="relative flex flex-col gap-0.5 px-4 py-2.5 not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-4 not-last:after:h-px not-last:after:scale-y-50 not-last:after:bg-ios-separator">
      <span className="flex items-baseline justify-between gap-3">
        <Text as="span" className="min-w-0 truncate text-ios-body text-ios-label">
          {title || url}
        </Text>
        <Text
          as="span"
          className="shrink-0 text-ios-footnote text-ios-secondary-label tabular-nums"
        >
          {detail}
        </Text>
      </span>
      {url ? (
        <Text
          as="span"
          family="mono"
          className="text-ios-footnote wrap-anywhere text-ios-secondary-label"
        >
          {url}
        </Text>
      ) : null}
      {hasText(issue) ? (
        <Text
          as="span"
          className={cn(
            "text-ios-footnote font-semibold",
            tone === "error" ? "text-ios-red" : "text-ios-orange",
          )}
        >
          {issue}
        </Text>
      ) : null}
    </li>
  );
}
