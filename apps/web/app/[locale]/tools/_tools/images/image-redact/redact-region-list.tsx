"use client";
import type * as React from "react";

import { TrashIcon } from "@workspace/icons/trash-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ImageRedactMessageKey } from "./image-redact-messages";
import type { RedactRegion, RedactStyle } from "./redact-regions";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { formatMessage } from "../../../../../../components/tools/tool-messages";

interface RedactRegionListProps {
  readonly messages: ToolMessages<ImageRedactMessageKey>;
  readonly onClear: () => void;
  readonly onDelete: (id: string) => void;
  readonly onSelect: (id: string) => void;
  readonly regions: readonly RedactRegion[];
  readonly selectedId: string | null;
}

const styleLabelKeys = {
  blur: "Blur",
  pixelate: "Pixelate",
  fill: "Solid Box",
} as const satisfies Record<RedactStyle, ImageRedactMessageKey>;

export function RedactRegionList({
  messages,
  onClear,
  onDelete,
  onSelect,
  regions,
  selectedId,
}: RedactRegionListProps): React.JSX.Element {
  return (
    <IosListSection className="px-0" header={messages["Covered Areas"]}>
      {regions.length === 0 ? (
        <li className="px-4 py-3">
          <Text className="text-ios-body text-ios-secondary-label">
            {messages["Nothing is covered yet."]}
          </Text>
        </li>
      ) : null}
      {regions.map(function renderRegion(region, index) {
        const name = formatMessage(messages["Area {number}"], { number: index + 1 });
        const isSelected = region.id === selectedId;
        return (
          <li
            key={region.id}
            className="relative flex min-h-11 items-center not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-4 not-last:after:h-px not-last:after:scale-y-50 not-last:after:bg-ios-separator"
          >
            <button
              type="button"
              aria-pressed={isSelected}
              className="flex min-h-11 flex-1 items-center justify-between gap-3 px-4 text-left outline-none focus-visible:bg-ios-fill active:bg-ios-grouped-cell-pressed"
              onClick={function selectRegion() {
                onSelect(region.id);
              }}
            >
              <Text
                as="span"
                className={cn(
                  "text-ios-body",
                  isSelected ? "font-semibold text-ios-tint" : "text-ios-label",
                )}
              >
                {name}
              </Text>
              <Text as="span" className="text-ios-body text-ios-secondary-label">
                {messages[styleLabelKeys[region.settings.style]]}
              </Text>
            </button>
            <button
              type="button"
              aria-label={`${messages["Delete Area"]}: ${name}`}
              className="flex size-11 items-center justify-center text-ios-red outline-none focus-visible:bg-ios-fill [&_svg]:size-4.5"
              onClick={function deleteRegion() {
                onDelete(region.id);
              }}
            >
              <TrashIcon aria-hidden="true" />
            </button>
          </li>
        );
      })}
      {regions.length > 1 ? (
        <li className="flex justify-end px-4 py-2">
          <button
            type="button"
            className="flex h-8 items-center px-2 text-ios-subheadline text-ios-red outline-none active:opacity-60"
            onClick={onClear}
          >
            {messages["Clear All"]}
          </button>
        </li>
      ) : null}
    </IosListSection>
  );
}
