"use client";
import type * as React from "react";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolCopyValueRow } from "../../../../../../components/tools/tool-copy-value-row";

interface ResultRowsProps {
  readonly copiedLabel: string;
  readonly copyLabel: string;
  readonly header?: string;
  readonly rows: readonly (readonly [label: string, value: string])[];
}

export function ResultRows({
  copiedLabel,
  copyLabel,
  header,
  rows,
}: ResultRowsProps): React.JSX.Element {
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
