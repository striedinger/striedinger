"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { formatBytes } from "../../../../../../lib/format-bytes";
import { hasText } from "../../../../../../lib/values";
import { ListActionRow } from "../shared/list-action-row";
import { usePreviewCaptions } from "../shared/use-preview-captions";

interface ConversionResultProps {
  readonly blob: Blob;
  readonly fileName: string;
  readonly labels: {
    readonly after: string;
    readonly before: string;
    readonly download: string;
    readonly larger: string;
    readonly note: string | null;
    readonly preview: string;
    readonly smaller: string;
  };
  readonly originalSize: number;
}

export function ConversionResult({
  blob,
  fileName,
  labels,
  originalSize,
}: ConversionResultProps): React.JSX.Element {
  const {
    attach: attachCaptions,
    picker: captionPicker,
    file: captionFile,
  } = usePreviewCaptions(blob, labels.preview, false);
  const change = originalSize > 0 ? Math.round((1 - blob.size / originalSize) * 100) : 0;
  return (
    <section aria-label={labels.preview} aria-live="polite" className="flex flex-col gap-4">
      <video
        aria-label={labels.preview}
        controls
        playsInline
        ref={function showConvertedVideo<VideoType extends HTMLVideoElement>(
          video: Readonly<VideoType> | null,
        ): (() => void) | undefined {
          if (!video) return undefined;
          const url = URL.createObjectURL(blob);
          video.setAttribute("src", url);
          return function releaseVideoUrl() {
            video.removeAttribute("src");
            video.load();
            URL.revokeObjectURL(url);
          };
        }}
        className="mx-4 max-h-[60vh] rounded-ios-xl bg-black shadow-ios-raised"
      >
        <track
          kind="captions"
          label={captionFile?.name ?? "WebVTT"}
          default={Boolean(captionFile)}
          ref={attachCaptions}
        />
      </video>
      {captionPicker}
      <IosListSection className="px-0">
        <IosValueRow label={labels.before} value={formatBytes(originalSize)} />
        <IosValueRow
          label={labels.after}
          value={`${formatBytes(blob.size)} · ${formatMessage(change >= 0 ? labels.smaller : labels.larger, { percent: Math.abs(change) })}`}
        />
        <ListActionRow
          label={labels.download}
          onClick={function downloadVideo() {
            downloadBlob(blob, fileName);
          }}
        />
      </IosListSection>
      {hasText(labels.note) ? (
        <Text className="px-5 text-ios-footnote text-ios-secondary-label">{labels.note}</Text>
      ) : null}
    </section>
  );
}
