"use client";

import type { Change } from "diff";

import { Text } from "@workspace/ui/components/text";

interface TextDiffViewProps {
  changes: readonly Change[];
  emptyLabel: string;
  heading: string;
}

/** Word-level changes: removed words struck through in red, added words in green. */
export function TextDiffView({ changes, emptyLabel, heading }: TextDiffViewProps) {
  return (
    <section className="flex flex-col gap-2">
      <Text as="h2" className="px-5 text-ios-subheadline font-semibold text-ios-secondary-label">
        {heading}
      </Text>
      <div className="max-h-96 overflow-y-auto rounded-ios-xl bg-ios-grouped-cell px-4 py-3.5 text-ios-body whitespace-pre-wrap text-ios-label">
        {changes.length === 0 ? (
          <span className="text-ios-secondary-label">{emptyLabel}</span>
        ) : (
          changes.map(function renderChange(change, index) {
            const key = `${index}-${change.added ? "a" : change.removed ? "r" : "s"}`;
            if (change.added) {
              return (
                <ins key={key} className="rounded-sm bg-ios-green/20 text-ios-label no-underline">
                  {change.value}
                </ins>
              );
            }
            if (change.removed) {
              return (
                <del key={key} className="rounded-sm bg-ios-red/20 text-ios-red line-through">
                  {change.value}
                </del>
              );
            }
            return <span key={key}>{change.value}</span>;
          })
        )}
      </div>
    </section>
  );
}
