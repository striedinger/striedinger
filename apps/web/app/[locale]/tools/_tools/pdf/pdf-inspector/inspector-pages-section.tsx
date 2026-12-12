"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ReadonlyValue } from "../../../../../../lib/values";
import type { PaperSizeName } from "../shared/paper-sizes";
import type { PdfBox, PdfPageInfo } from "./inspect-pdf";
import type { PdfInspectorMessageKey } from "./pdf-inspector-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { getNumberFormat } from "../../../../../../lib/intl-cache";
import { formatPageRanges } from "../shared/page-ranges";
import { matchPaperSize, pointsToInches, pointsToMillimeters } from "../shared/paper-sizes";
import { type getOrientation, getVisiblePageSize, groupPagesBySize } from "./page-size-groups";

interface InspectorPagesSectionProps {
  readonly locale: string;
  readonly messages: ToolMessages<PdfInspectorMessageKey>;
  readonly pages: readonly PdfPageInfo[];
}

type LengthUnit = "pt" | "mm" | "in";

const maximumTableRows = 500;

const translatedPaperNames: Partial<Record<PaperSizeName, PdfInspectorMessageKey>> = {
  Executive: "Executive",
  Legal: "Legal",
  Letter: "Letter",
  Tabloid: "Tabloid",
};

export function InspectorPagesSection({
  locale,
  messages,
  pages,
}: InspectorPagesSectionProps): React.JSX.Element {
  const [unit, setUnit] = useState<LengthUnit>("mm");
  const groups = groupPagesBySize(pages);
  const numberFormat = getNumberFormat(locale, { maximumFractionDigits: unit === "mm" ? 1 : 2 });

  function formatLength(points: number) {
    const value =
      unit === "mm" ? pointsToMillimeters(points) : unit === "in" ? pointsToInches(points) : points;
    return numberFormat.format(value);
  }

  function formatSize(width: number, height: number) {
    return `${formatLength(width)} × ${formatLength(height)} ${unit}`;
  }

  function formatBox(box: PdfBox | undefined) {
    return box ? `${formatLength(box.width)} × ${formatLength(box.height)}` : "—";
  }

  function paperLabel(name: PaperSizeName | undefined) {
    if (!name) return messages["Custom size"];
    const key = translatedPaperNames[name];
    return key ? messages[key] : name;
  }

  function orientationLabel(orientation: ReturnType<typeof getOrientation>) {
    return orientation === "landscape"
      ? messages.Landscape
      : orientation === "portrait"
        ? messages.Portrait
        : messages.Square;
  }

  const visiblePages = pages.slice(0, maximumTableRows);

  return (
    <>
      <IosSegmentedControl
        label={messages.Units}
        value={unit}
        options={[
          { value: "mm", label: "mm" },
          { value: "in", label: "in" },
          { value: "pt", label: "pt" },
        ]}
        onChange={setUnit}
      />
      <IosListSection className="px-0" header={messages["Page Sizes"]}>
        {groups.map(function renderGroup<GroupType extends (typeof groups)[number]>(
          group: ReadonlyValue<GroupType>,
        ) {
          return (
            <IosValueRow
              key={`${group.width}x${group.height}`}
              label={`${paperLabel(group.paperName)} · ${orientationLabel(group.orientation)} · ${formatSize(group.width, group.height)}`}
              value={formatPageRanges(group.pages)}
            />
          );
        })}
      </IosListSection>
      <section aria-label={messages.Pages} className="flex flex-col">
        <div className="overflow-x-auto rounded-ios-xl bg-ios-grouped-cell">
          <table className="w-full min-w-max text-left text-ios-footnote tabular-nums">
            <thead className="text-ios-secondary-label">
              <tr>
                <th scope="col" className="px-3 py-2 font-semibold">
                  {messages.Page}
                </th>
                <th scope="col" className="px-3 py-2 font-semibold">
                  {messages.Size}
                </th>
                <th scope="col" className="px-3 py-2 font-semibold">
                  {messages.Rotation}
                </th>
                <th scope="col" className="px-3 py-2 font-semibold">
                  {messages["Media box"]}
                </th>
                <th scope="col" className="px-3 py-2 font-semibold">
                  {messages["Crop box"]}
                </th>
                <th scope="col" className="px-3 py-2 font-semibold">
                  {messages["Bleed box"]}
                </th>
                <th scope="col" className="px-3 py-2 font-semibold">
                  {messages["Trim box"]}
                </th>
                <th scope="col" className="px-3 py-2 font-semibold">
                  {messages["Art box"]}
                </th>
              </tr>
            </thead>
            <tbody className="text-ios-label">
              {visiblePages.map(function renderPage(page) {
                const { height, width } = getVisiblePageSize(page);
                return (
                  <tr key={page.number} className="border-t border-ios-separator">
                    <th scope="row" className="px-3 py-2 font-semibold">
                      {page.number}
                    </th>
                    <td className="px-3 py-2">
                      {formatSize(width, height)}
                      <span className="text-ios-secondary-label">
                        {` · ${paperLabel(matchPaperSize(width, height)?.name)}`}
                      </span>
                    </td>
                    <td className="px-3 py-2">{page.rotation}°</td>
                    <td className="px-3 py-2">{formatBox(page.mediaBox)}</td>
                    <td className="px-3 py-2">{formatBox(page.cropBox)}</td>
                    <td className="px-3 py-2">{formatBox(page.bleedBox)}</td>
                    <td className="px-3 py-2">{formatBox(page.trimBox)}</td>
                    <td className="px-3 py-2">{formatBox(page.artBox)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {pages.length > maximumTableRows ? (
          <Text className="px-5 pt-2 text-ios-footnote text-ios-secondary-label">
            {formatMessage(messages["Showing the first {count} pages."], {
              count: maximumTableRows,
            })}
          </Text>
        ) : null}
      </section>
    </>
  );
}
