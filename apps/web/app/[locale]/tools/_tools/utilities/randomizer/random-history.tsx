import type * as React from "react";

import { Text } from "@workspace/ui/components/text";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";

export interface HistoryEntry {
  readonly detail: string;
  readonly id: string;
  readonly value: string;
}

interface RandomHistoryProps {
  readonly clearLabel: string;
  readonly entries: readonly HistoryEntry[];
  readonly heading: string;
  readonly onClear: () => void;
}

export function RandomHistory({
  clearLabel,
  entries,
  heading,
  onClear,
}: RandomHistoryProps): React.JSX.Element | null {
  if (entries.length === 0) return null;
  return (
    <IosListSection
      className="px-0"
      header={
        <span className="flex items-center justify-between gap-3">
          <Text as="span">{heading}</Text>
          <button type="button" className={iosChipButtonClassName} onClick={onClear}>
            {clearLabel}
          </button>
        </span>
      }
    >
      {entries.map(function renderEntry(entry) {
        return <IosValueRow key={entry.id} label={entry.value} value={entry.detail} />;
      })}
    </IosListSection>
  );
}
