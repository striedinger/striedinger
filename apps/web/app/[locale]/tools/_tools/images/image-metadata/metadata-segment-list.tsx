import type * as React from "react";

import { ChevronRightIcon } from "@workspace/icons/chevron-right-icon";
import { Text } from "@workspace/ui/components/text";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { MetadataSegments } from "./describe-metadata";
import type { ImageMetadataMessageKey } from "./image-metadata-messages";

import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { formatTagValue } from "./describe-metadata";

interface MetadataSegmentListProps {
  readonly messages: ToolMessages<ImageMetadataMessageKey>;
  readonly segments: MetadataSegments;
}

const maxTagsPerBlock = 400;

export function MetadataSegmentList({
  messages,
  segments,
}: MetadataSegmentListProps): React.JSX.Element {
  const blocks = Object.entries(segments).flatMap(function selectBlock([name, tags]: readonly [
    string,
    Readonly<Record<string, unknown>> | undefined,
  ]) {
    if (!tags || typeof tags !== "object") return [];
    const entries = Object.entries(tags).filter(function hasValue(
      entry: readonly [string, unknown],
    ) {
      return entry[1] !== undefined && entry[1] !== null;
    });
    return entries.length > 0 ? [{ name, entries }] : [];
  });

  return (
    <section className="flex flex-col" aria-label={messages["All Metadata"]}>
      <Text
        as="h3"
        className="px-5 pt-4 pb-1.5 text-ios-subheadline font-semibold text-ios-secondary-label"
      >
        {messages["All Metadata"]}
      </Text>
      {blocks.length === 0 ? (
        <Text className="rounded-ios-xl bg-ios-grouped-cell px-4 py-3 text-ios-body text-ios-secondary-label">
          {messages["No embedded metadata was found."]}
        </Text>
      ) : (
        <div className="flex flex-col overflow-hidden rounded-ios-xl bg-ios-grouped-cell">
          {blocks.map(function renderBlock(block: {
            readonly name: string;
            readonly entries: readonly (readonly [string, unknown])[];
          }) {
            return (
              <details
                key={block.name}
                className="group not-last:border-b not-last:border-ios-separator"
              >
                <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 px-4 py-2 outline-none select-none focus-visible:bg-ios-fill [&::-webkit-details-marker]:hidden">
                  <Text
                    as="span"
                    className="flex-1 text-ios-body font-medium text-ios-label uppercase"
                  >
                    {block.name}
                  </Text>
                  <Text
                    as="span"
                    className="text-ios-subheadline text-ios-secondary-label tabular-nums"
                  >
                    {formatMessage(messages["{count} tags"], { count: block.entries.length })}
                  </Text>
                  <ChevronRightIcon
                    aria-hidden="true"
                    className="size-3.5 text-ios-tertiary-label transition-transform duration-200 group-open:rotate-90 motion-reduce:transition-none"
                  />
                </summary>
                <ul className="m-0 list-none border-t border-ios-separator p-0">
                  {block.entries.slice(0, maxTagsPerBlock).map(function renderTag([
                    key,
                    value,
                  ]: readonly [string, unknown]) {
                    return (
                      <IosValueRow
                        key={key}
                        label={key}
                        value={formatTagValue(value)}
                        monospaceLabel
                      />
                    );
                  })}
                </ul>
              </details>
            );
          })}
        </div>
      )}
    </section>
  );
}
