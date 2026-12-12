"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { PdfFontInfo } from "./inspect-pdf";
import type { PdfInspectorMessageKey } from "./pdf-inspector-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { formatPageRanges } from "../shared/page-ranges";

interface InspectorFontsSectionProps {
  readonly fonts: readonly PdfFontInfo[];
  readonly messages: ToolMessages<PdfInspectorMessageKey>;
}

export function InspectorFontsSection<Props extends InspectorFontsSectionProps>({
  fonts,
  messages,
}: Readonly<Props>): React.JSX.Element {
  if (fonts.length === 0) {
    return (
      <Text className="px-5 text-ios-subheadline text-ios-secondary-label">
        {messages["This PDF uses no fonts."]}
      </Text>
    );
  }
  const hasMissingFonts = fonts.some(function isNotEmbedded<FontType extends PdfFontInfo>(
    font: Readonly<FontType>,
  ) {
    return !font.embedded;
  });

  return (
    <IosListSection
      className="px-0"
      header={`${messages.Fonts} (${fonts.length})`}
      footer={
        hasMissingFonts
          ? messages["Fonts that are not embedded look different on devices that lack them."]
          : undefined
      }
    >
      {fonts.map(function renderFont<FontType extends PdfFontInfo>(font: Readonly<FontType>) {
        const details = [
          font.type,
          font.encoding,
          `${messages.Pages} ${formatPageRanges(font.pages)}`,
        ].filter(Boolean);
        return (
          <li
            key={font.id}
            className="relative flex min-h-11 flex-col gap-1 px-4 py-2.5 not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-4 not-last:after:h-px not-last:after:scale-y-50 not-last:after:bg-ios-separator"
          >
            <span className="flex items-center gap-2">
              <Text as="span" className="min-w-0 flex-1 text-ios-body wrap-anywhere text-ios-label">
                {font.name}
              </Text>
              {font.subset ? (
                <Text
                  as="span"
                  className="shrink-0 rounded-full bg-ios-fill px-2 py-0.5 text-ios-caption1 text-ios-secondary-label"
                >
                  {messages.Subset}
                </Text>
              ) : null}
              <Text
                as="span"
                className={cn(
                  "shrink-0 rounded-full px-2 py-0.5 text-ios-caption1 font-medium",
                  font.embedded
                    ? "bg-ios-green/15 text-ios-green"
                    : "bg-ios-orange/15 text-ios-orange",
                )}
              >
                {font.embedded ? messages.Embedded : messages["Not embedded"]}
              </Text>
            </span>
            <Text as="span" className="text-ios-footnote text-ios-secondary-label">
              {details.join(" · ")}
            </Text>
          </li>
        );
      })}
    </IosListSection>
  );
}
