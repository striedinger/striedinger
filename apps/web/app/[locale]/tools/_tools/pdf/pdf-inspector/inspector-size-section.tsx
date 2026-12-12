"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { PdfSizeBreakdown } from "./inspect-pdf";
import type { PdfInspectorMessageKey } from "./pdf-inspector-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { formatBytes } from "../../../../../../lib/format-bytes";
import { getNumberFormat } from "../../../../../../lib/intl-cache";

interface InspectorSizeSectionProps {
  readonly fileSize: number;
  readonly locale: string;
  readonly messages: ToolMessages<PdfInspectorMessageKey>;
  readonly size: PdfSizeBreakdown;
}

const categories = [
  ["images", "Images", "bg-ios-blue"],
  ["fonts", "Fonts", "bg-ios-purple"],
  ["content", "Page content", "bg-ios-green"],
  ["metadata", "Metadata", "bg-ios-orange"],
  ["attachments", "Attachments", "bg-ios-yellow"],
  ["other", "Other", "bg-ios-gray"],
] as const satisfies ReadonlyArray<
  readonly [keyof PdfSizeBreakdown, PdfInspectorMessageKey, string]
>;

export function InspectorSizeSection<Props extends InspectorSizeSectionProps>({
  fileSize,
  locale,
  messages,
  size,
}: Readonly<Props>): React.JSX.Element {
  const percentFormat = getNumberFormat(locale, { style: "percent", maximumFractionDigits: 1 });
  const measured = categories.reduce(function sum(total, [key]) {
    return total + size[key];
  }, 0);

  return (
    <IosListSection
      className="px-0"
      header={messages["Size Breakdown"]}
      footer={`${messages.Total}: ${formatBytes(fileSize)}`}
    >
      <li className="px-4 pt-3.5 pb-2">
        <div aria-hidden="true" className="flex h-3 overflow-hidden rounded-full bg-ios-fill">
          {categories.map(function renderSegment([key, , colorClassName]) {
            const share = measured === 0 ? 0 : size[key] / measured;
            return share > 0 ? (
              <span key={key} className={colorClassName} style={{ width: `${share * 100}%` }} />
            ) : null;
          })}
        </div>
      </li>
      {categories.map(function renderCategory([key, labelKey, colorClassName]) {
        const share = measured === 0 ? 0 : size[key] / measured;
        return (
          <li
            key={key}
            className="relative flex min-h-11 items-center gap-3 px-4 py-2 not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-4 not-last:after:h-px not-last:after:scale-y-50 not-last:after:bg-ios-separator"
          >
            <span
              aria-hidden="true"
              className={`size-2.5 shrink-0 rounded-full ${colorClassName}`}
            />
            <Text as="span" className="flex-1 text-ios-body text-ios-label">
              {messages[labelKey]}
            </Text>
            <Text as="span" className="text-ios-body text-ios-secondary-label tabular-nums">
              {`${formatBytes(size[key])} · ${percentFormat.format(share)}`}
            </Text>
          </li>
        );
      })}
    </IosListSection>
  );
}
