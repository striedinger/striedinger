import type * as React from "react";

import { Text } from "@workspace/ui/components/text";

import type { VideoEditorLabels } from "./types";

import { BlobImage } from "../../../components/blob-image";
import { iosChipButtonClassName } from "../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../components/ios/ios-list-section";
import { formatClock } from "./captions";

interface VideoCoverSectionProps {
  readonly cover: { readonly blob: Blob; readonly time: number } | null;
  readonly isCapturing: boolean;
  readonly labels: VideoEditorLabels;
  readonly onSaveCover: () => void;
  readonly onUseCurrentFrame: () => void;
}

export function VideoCoverSection({
  cover,
  isCapturing,
  labels,
  onSaveCover,
  onUseCurrentFrame,
}: VideoCoverSectionProps): React.JSX.Element {
  return (
    <IosListSection className="px-0" header={labels.cover} footer={labels.coverFooter}>
      <li className="flex items-center gap-3 px-4 py-3">
        {cover ? (
          <BlobImage
            blob={cover.blob}
            alt={`${labels.cover} ${formatClock(cover.time)}`}
            className="h-16 w-auto max-w-28 shrink-0 rounded-ios-xs bg-black object-contain"
          />
        ) : null}
        <div className="flex min-w-0 flex-1 flex-col items-start gap-2">
          {cover ? (
            <Text className="text-ios-footnote text-ios-secondary-label tabular-nums">
              {formatClock(cover.time)}
            </Text>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={isCapturing}
              className={iosChipButtonClassName}
              onClick={onUseCurrentFrame}
            >
              {labels.useCurrentFrame}
            </button>
            {cover ? (
              <button type="button" className={iosChipButtonClassName} onClick={onSaveCover}>
                {labels.saveCoverImage}
              </button>
            ) : null}
          </div>
        </div>
      </li>
    </IosListSection>
  );
}
