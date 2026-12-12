import type * as React from "react";
import type { ReactNode } from "react";

import { Text } from "@workspace/ui/components/text";

import type { RegexMatch } from "./regex-run";

interface RegexHighlightedTextProps {
  readonly heading: string;
  readonly matches: readonly RegexMatch[];
  readonly text: string;
}

const highlightClassNames = ["bg-ios-yellow/40", "bg-ios-blue/25"] as const;

export function RegexHighlightedText<Props extends RegexHighlightedTextProps>({
  heading,
  matches,
  text,
}: Readonly<Props>): React.JSX.Element {
  const pieces: ReactNode[] = [];
  let cursor = 0;
  for (const [position, match] of matches.entries()) {
    if (match.index < cursor) continue;
    if (match.index > cursor) pieces.push(text.slice(cursor, match.index));
    pieces.push(
      match.value === "" ? (
        <span
          key={`${match.index}-empty`}
          className="inline-block h-4 w-0.5 translate-y-0.5 bg-ios-orange"
        />
      ) : (
        <mark
          key={match.index}
          className={`rounded-ios-xs text-ios-label ${highlightClassNames[position % 2] ?? ""}`}
        >
          {match.value}
        </mark>
      ),
    );
    cursor = match.end;
  }
  pieces.push(text.slice(cursor));

  return (
    <section className="flex flex-col gap-2">
      <Text as="h2" className="px-5 text-ios-subheadline font-semibold text-ios-secondary-label">
        {heading}
      </Text>
      <Text
        as="p"
        family="mono"
        className="max-h-96 overflow-auto rounded-ios-xl bg-ios-grouped-cell px-4 py-3.5 text-ios-subheadline wrap-anywhere whitespace-pre-wrap text-ios-label"
      >
        {pieces}
      </Text>
    </section>
  );
}
