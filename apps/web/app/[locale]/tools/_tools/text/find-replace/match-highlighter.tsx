"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useRef, type ReactNode } from "react";

import type { TextMatch } from "./search-text";

interface MatchHighlighterProps {
  readonly currentIndex: number;
  readonly label: string;
  readonly matches: readonly TextMatch[];
  readonly text: string;
}

export function MatchHighlighter({
  currentIndex,
  label,
  matches,
  text,
}: MatchHighlighterProps): React.JSX.Element {
  const containerRef = useRef<HTMLDivElement>(null);
  const currentRef = useRef<HTMLElement>(null);
  const currentStart = matches[currentIndex]?.start;

  useEffect(
    function revealCurrentMatch() {
      const container = containerRef.current;
      const mark = currentRef.current;
      if (!container || !mark || currentStart === undefined) return;
      const markTop = mark.offsetTop;
      if (
        markTop < container.scrollTop ||
        markTop > container.scrollTop + container.clientHeight - 24
      ) {
        container.scrollTop = Math.max(0, markTop - container.clientHeight / 3);
      }
    },
    [currentStart],
  );

  const parts: ReactNode[] = [];
  let cursor = 0;
  matches.forEach(function addMatch(match, index) {
    if (match.start > cursor) parts.push(text.slice(cursor, match.start));
    const isCurrent = index === currentIndex;
    parts.push(
      <mark
        key={match.start}
        ref={isCurrent ? currentRef : undefined}
        aria-current={isCurrent || undefined}
        className={cn(
          "rounded-ios-xs text-ios-label",
          isCurrent ? "bg-ios-orange text-white" : "bg-ios-yellow/40",
          match.start === match.end && "inline-block w-0.5 bg-ios-orange",
        )}
      >
        {text.slice(match.start, match.end)}
      </mark>,
    );
    cursor = Math.max(cursor, match.end);
  });
  parts.push(text.slice(cursor));

  return (
    <section
      ref={containerRef}

      aria-label={label}
      className="relative h-88 overflow-auto rounded-ios-xl bg-ios-grouped-cell px-4 py-3.5 lg:h-128"
    >
      <Text
        as="pre"
        family="mono"
        className="text-ios-subheadline wrap-anywhere whitespace-pre-wrap text-ios-label"
      >
        {parts}
      </Text>
    </section>
  );
}
