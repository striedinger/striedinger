"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { PdfCount, PdfImageInfo } from "./inspect-pdf";
import type { PdfInspectorMessageKey } from "./pdf-inspector-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { formatBytes } from "../../../../../../lib/format-bytes";
import { getNumberFormat } from "../../../../../../lib/intl-cache";
import { formatPageRanges } from "../shared/page-ranges";

interface InspectorImagesSectionProps {
  readonly colorSpaces: readonly PdfCount[];
  readonly images: readonly PdfImageInfo[];
  readonly locale: string;
  readonly messages: ToolMessages<PdfInspectorMessageKey>;
}

const maximumImageRows = 300;

export function InspectorImagesSection<Props extends InspectorImagesSectionProps>({
  colorSpaces,
  images,
  locale,
  messages,
}: Readonly<Props>): React.JSX.Element {
  const integerFormat = getNumberFormat(locale, { maximumFractionDigits: 0 });

  return (
    <>
      {colorSpaces.length > 0 ? (
        <IosListSection className="px-0" header={messages["Color Spaces"]}>
          {colorSpaces.map(function renderColorSpace(colorSpace) {
            return (
              <IosValueRow
                key={colorSpace.name}
                label={colorSpace.name}
                value={String(colorSpace.count)}
              />
            );
          })}
        </IosListSection>
      ) : null}
      {images.length === 0 ? (
        <Text className="px-5 text-ios-subheadline text-ios-secondary-label">
          {messages["This PDF has no images."]}
        </Text>
      ) : (
        <section aria-label={messages.Images} className="flex flex-col">
          <Text
            as="h2"
            className="px-5 pt-4 pb-1.5 text-ios-subheadline font-semibold text-ios-secondary-label"
          >
            {`${messages.Images} (${images.length})`}
          </Text>
          <div className="overflow-x-auto rounded-ios-xl bg-ios-grouped-cell">
            <table className="w-full min-w-max text-left text-ios-footnote tabular-nums">
              <thead className="text-ios-secondary-label">
                <tr>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    {messages.Size}
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    {messages["Color Spaces"]}
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    {messages["Bits per component"]}
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    {messages.Compression}
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    {messages.Total}
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    {messages.Pages}
                  </th>
                </tr>
              </thead>
              <tbody className="text-ios-label">
                {images.slice(0, maximumImageRows).map(function renderImage<
                  ImageType extends PdfImageInfo,
                >(image: Readonly<ImageType>) {
                  return (
                    <tr key={image.id} className="border-t border-ios-separator">
                      <td className="px-3 py-2">
                        {`${integerFormat.format(image.width)} × ${integerFormat.format(image.height)} px`}
                      </td>
                      <td className="px-3 py-2">{image.colorSpace}</td>
                      <td className="px-3 py-2">{image.bitsPerComponent ?? "—"}</td>
                      <td className="px-3 py-2">{image.filters.join(", ") || "—"}</td>
                      <td className="px-3 py-2">{formatBytes(image.bytes)}</td>
                      <td className="px-3 py-2">{formatPageRanges(image.pages)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
