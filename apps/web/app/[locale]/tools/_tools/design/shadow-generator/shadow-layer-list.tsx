"use client";
import type * as React from "react";

import { CheckIcon } from "@workspace/icons/check-icon";
import { PlusIcon } from "@workspace/icons/plus-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { formatShadowColor, type ShadowLayer } from "./shadow";

interface ShadowLayerListProps {
  readonly addLabel: string;
  readonly heading: string;
  readonly layerLabel: string;
  readonly layers: readonly ShadowLayer[];
  readonly onAdd: () => void;
  readonly onRemove: (id: string) => void;
  readonly onSelect: (id: string) => void;
  readonly removeLabel: string;
  readonly selectedId: string;
}

export function ShadowLayerList({
  addLabel,
  heading,
  layerLabel,
  layers,
  onAdd,
  onRemove,
  onSelect,
  removeLabel,
  selectedId,
}: ShadowLayerListProps): React.JSX.Element {
  return (
    <IosListSection
      className="px-0"
      header={heading}
      footer={
        <span className="flex gap-2 pt-1">
          <button
            type="button"
            className={cn(iosChipButtonClassName, "gap-1 [&_svg]:size-4")}
            onClick={onAdd}
          >
            <PlusIcon aria-hidden="true" />
            {addLabel}
          </button>
          <button
            type="button"
            disabled={layers.length === 0}
            className={cn(iosChipButtonClassName, "text-ios-red")}
            onClick={function removeSelected() {
              onRemove(selectedId);
            }}
          >
            {removeLabel}
          </button>
        </span>
      }
    >
      {layers.map(function renderLayer(layer, index) {
        const isSelected = layer.id === selectedId;
        return (
          <li
            key={layer.id}
            className="relative not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-4 not-last:after:h-px not-last:after:scale-y-50 not-last:after:bg-ios-separator"
          >
            <button
              type="button"
              aria-pressed={isSelected}
              className="flex min-h-11 w-full items-center gap-3 px-4 py-1.5 text-left outline-none focus-visible:bg-ios-fill active:bg-ios-grouped-cell-pressed"
              onClick={function selectLayer() {
                onSelect(layer.id);
              }}
            >
              <span
                aria-hidden="true"
                className="size-5 shrink-0 rounded-full ring-1 ring-ios-separator ring-inset"
                style={{ backgroundColor: formatShadowColor(layer.color, layer.opacity) }}
              />
              <span className="flex min-w-0 flex-1 flex-col">
                <Text as="span" className="text-ios-body text-ios-label">
                  {formatMessage(layerLabel, { index: index + 1 })}
                </Text>
                <Text
                  as="span"
                  family="mono"
                  className="truncate text-ios-caption1 text-ios-secondary-label"
                >
                  {`${layer.inset ? "inset " : ""}${String(layer.x)} ${String(layer.y)} ${String(layer.blur)} ${String(layer.spread)}`}
                </Text>
              </span>
              {isSelected ? (
                <CheckIcon aria-hidden="true" className="size-4.5 text-ios-tint" />
              ) : null}
            </button>
          </li>
        );
      })}
    </IosListSection>
  );
}
