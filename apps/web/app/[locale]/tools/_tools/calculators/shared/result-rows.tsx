"use client";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolCopyValueRow } from "../../../../../../components/tools/tool-copy-value-row";

interface ResultRowsProps {
  copiedLabel: string;
  copyLabel: string;
  header?: string;
  rows: readonly (readonly [label: string, value: string])[];
}

/** A grouped list of labelled results, each copied with a tap. */
export function ResultRows({ copiedLabel, copyLabel, header, rows }: ResultRowsProps) {
  return (
    <IosListSection className="px-0" header={header}>
      {rows.map(function renderRow([label, value]) {
        return (
          <ToolCopyValueRow
            key={label}
            label={label}
            value={value}
            copyLabel={copyLabel}
            copiedLabel={copiedLabel}
          />
        );
      })}
    </IosListSection>
  );
}
