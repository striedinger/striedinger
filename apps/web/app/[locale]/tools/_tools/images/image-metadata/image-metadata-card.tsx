"use client";
import type * as React from "react";

import { XIcon } from "@workspace/icons/x-icon";
import { Text } from "@workspace/ui/components/text";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ImageMetadataMessageKey } from "./image-metadata-messages";
import type { ImageMetadata } from "./read-image-metadata";

import { BlobImage } from "../../../../../../components/blob-image";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { formatBytes } from "../../../../../../lib/format-bytes";
import { getNumberFormat } from "../../../../../../lib/intl-cache";
import { hasText, hasKey } from "../../../../../../lib/values";
import { formatAspectRatio } from "./describe-metadata";
import { MetadataCameraSection } from "./metadata-camera-section";
import { createMetadataJson } from "./metadata-json";
import { MetadataLocationSection } from "./metadata-location-section";
import { MetadataSegmentList } from "./metadata-segment-list";

export interface MetadataItem {
  readonly failed?: boolean | undefined;
  readonly file: File;
  readonly id: string;
  readonly metadata?: ImageMetadata | undefined;
}

interface ImageMetadataCardProps {
  readonly item: MetadataItem;
  readonly locale: string;
  readonly messages: ToolMessages<ImageMetadataMessageKey>;
  readonly onRemove: () => void;
}

const colorModelLabels = {
  gray: "Grayscale",
  grayAlpha: "Grayscale with alpha",
  indexed: "Indexed",
} as const satisfies Record<string, ImageMetadataMessageKey>;

export function ImageMetadataCard<Props extends ImageMetadataCardProps>({
  item,
  locale,
  messages,
  onRemove,
}: Readonly<Props>): React.JSX.Element {
  const { metadata } = item;
  const json = metadata ? JSON.stringify(createMetadataJson(item.file, metadata), null, 2) : "";
  const { width, height, header } = metadata ?? {};
  const colorModel = header?.colorModel;

  return (
    <article className="flex flex-col gap-4" aria-label={item.file.name}>
      <div className="flex items-center gap-3 px-1">
        <BlobImage
          alt=""
          blob={item.file}
          className="size-14 shrink-0 rounded-ios-md bg-ios-grouped-cell object-cover shadow-ios-raised"
        />
        <Text
          as="h2"
          className="min-w-0 flex-1 truncate text-ios-body font-semibold text-ios-label"
        >
          {item.file.name}
        </Text>
        {json ? (
          <ToolCopyButton
            label={messages["Copy JSON"]}
            copiedLabel={messages.Copied}
            value={json}
          />
        ) : null}
        <button
          type="button"
          aria-label={`${messages.Remove} ${item.file.name}`}
          className="flex size-8 shrink-0 items-center justify-center rounded-full bg-ios-fill text-ios-secondary-label outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/50 active:opacity-60 [&_svg]:size-4"
          onClick={onRemove}
        >
          <XIcon aria-hidden="true" />
        </button>
      </div>
      {(item.failed ?? false) ? (
        <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
          {messages["This file could not be read."]}
        </Text>
      ) : null}
      {!metadata && !(item.failed ?? false) ? (
        <Text aria-live="polite" className="px-5 text-ios-footnote text-ios-secondary-label">
          {messages["Reading…"]}
        </Text>
      ) : null}
      {metadata ? (
        <>
          <IosListSection className="px-0" header={messages.Image}>
            {width !== undefined && height !== undefined ? (
              <>
                <IosValueRow label={messages.Dimensions} value={`${width} × ${height} px`} />
                <IosValueRow
                  label={messages["Aspect Ratio"]}
                  value={formatAspectRatio(width, height)}
                />
                <IosValueRow
                  label={messages.Megapixels}
                  value={`${getNumberFormat(locale, { maximumFractionDigits: 1 }).format((width * height) / 1_000_000)} MP`}
                />
              </>
            ) : null}
            <IosValueRow label={messages["File Size"]} value={formatBytes(item.file.size)} />
            <IosValueRow
              label={messages.Type}
              value={
                item.file.type === "" ? (header?.container.toUpperCase() ?? "—") : item.file.type
              }
            />
            {colorModel ? (
              <IosValueRow
                label={messages["Color Model"]}
                value={
                  hasKey(colorModelLabels, colorModel)
                    ? messages[colorModelLabels[colorModel]]
                    : colorModel.toUpperCase()
                }
              />
            ) : null}
            {header?.bitsPerChannel === undefined ? null : (
              <IosValueRow
                label={messages["Bit Depth"]}
                value={formatMessage(messages["{count}-bit"], { count: header.bitsPerChannel })}
              />
            )}
            {hasText(metadata.summary.colorProfile) ? (
              <IosValueRow
                label={messages["Color Profile"]}
                value={metadata.summary.colorProfile}
              />
            ) : null}
          </IosListSection>
          <MetadataCameraSection locale={locale} messages={messages} summary={metadata.summary} />
          {metadata.summary.location ? (
            <MetadataLocationSection
              location={metadata.summary.location}
              locale={locale}
              messages={messages}
            />
          ) : null}
          <MetadataSegmentList messages={messages} segments={metadata.segments} />
        </>
      ) : null}
    </article>
  );
}
