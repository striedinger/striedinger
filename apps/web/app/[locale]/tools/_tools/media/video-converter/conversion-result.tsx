"use client";

import { Text } from "@workspace/ui/components/text";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { formatBytes } from "../../../../../../lib/format-bytes";
import { ListActionRow } from "../shared/list-action-row";

interface ConversionResultProps {
  blob: Blob;
  fileName: string;
  labels: {
    after: string;
    before: string;
    download: string;
    larger: string;
    note: string | null;
    preview: string;
    smaller: string;
  };
  originalSize: number;
}

/** The converted video with a before-and-after size comparison and a download action. */
export function ConversionResult({ blob, fileName, labels, originalSize }: ConversionResultProps) {
  const change = originalSize > 0 ? Math.round((1 - blob.size / originalSize) * 100) : 0;
  return (
    <section aria-label={labels.preview} aria-live="polite" className="flex flex-col gap-4">
      {/* oxlint-disable-next-line jsx-a11y/media-has-caption -- the converted copy of the person's own video has no captions to offer */}
      <video
        aria-label={labels.preview}
        controls
        playsInline
        ref={function showConvertedVideo(video) {
          if (!video) return undefined;
          const url = URL.createObjectURL(blob);
          video.src = url;
          return function releaseVideoUrl() {
            video.removeAttribute("src");
            video.load();
            URL.revokeObjectURL(url);
          };
        }}
        className="mx-4 max-h-[60vh] rounded-ios-xl bg-black shadow-ios-raised"
      />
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
      {labels.note ? (
        <Text className="px-5 text-ios-footnote text-ios-secondary-label">{labels.note}</Text>
      ) : null}
    </section>
  );
}
