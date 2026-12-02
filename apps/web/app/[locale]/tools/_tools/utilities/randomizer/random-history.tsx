import { Text } from "@workspace/ui/components/text";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";

export interface HistoryEntry {
  detail: string;
  id: string;
  value: string;
}

interface RandomHistoryProps {
  clearLabel: string;
  entries: readonly HistoryEntry[];
  heading: string;
  onClear: () => void;
}

/** The results drawn so far in this session, newest first. They are kept only in memory. */
export function RandomHistory({ clearLabel, entries, heading, onClear }: RandomHistoryProps) {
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
