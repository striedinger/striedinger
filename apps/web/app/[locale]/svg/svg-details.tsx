import type * as React from "react";

import type { SvgEditorLabels, SvgInspection } from "./types";

import { IosListSection } from "../../../components/ios/ios-list-section";
import { IosValueRow } from "../../../components/ios/ios-value-row";
import { formatBytes } from "../../../lib/format-bytes";
import { getNumberFormat } from "../../../lib/intl-cache";
interface SvgDetailsProps {
  readonly validInspection: Extract<SvgInspection, { status: "valid" }> | null;
  readonly locale: string;
  readonly labels: SvgEditorLabels;
}
export function SvgDetails({
  labels,
  locale,
  validInspection,
}: SvgDetailsProps): React.JSX.Element {
  const numberFormat = getNumberFormat(locale, { maximumFractionDigits: 2 });
  return (
    <IosListSection className="px-0 lg:col-start-2" header={labels.details}>
      <IosValueRow
        label={labels.dimensions}
        value={
          validInspection !== null &&
          validInspection.width !== null &&
          validInspection.height !== null
            ? `${numberFormat.format(validInspection.width)} × ${numberFormat.format(validInspection.height)}`
            : "—"
        }
      />
      <IosValueRow
        label={labels.fileSize}
        value={validInspection ? formatBytes(validInspection.byteLength) : "—"}
      />
      <IosValueRow
        label={labels.elements}
        value={validInspection ? numberFormat.format(validInspection.elementCount) : "—"}
      />
    </IosListSection>
  );
}
