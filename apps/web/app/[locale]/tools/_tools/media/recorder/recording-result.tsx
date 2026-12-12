"use client";
import type * as React from "react";
import type { ReactNode } from "react";

import type { Recording } from "./use-media-recorder";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { formatBytes } from "../../../../../../lib/format-bytes";
import { formatTime } from "../shared/format-time";
import { ListActionRow } from "../shared/list-action-row";
import { usePreviewCaptions } from "../shared/use-preview-captions";

interface RecordingResultProps {
  readonly children?: ReactNode;
  readonly fileStem: string;
  readonly isAudio: boolean;
  readonly labels: {
    readonly delete: string;
    readonly download: string;
    readonly duration: string;
    readonly preview: string;
    readonly size: string;
  };
  readonly onDelete: () => void;
  readonly recording: Recording;
}

export function RecordingResult<InputProps extends RecordingResultProps>({
  children,
  fileStem,
  isAudio,
  labels,
  onDelete,
  recording,
}: Readonly<InputProps>): React.JSX.Element {
  const {
    attach: attachCaptions,
    picker: captionPicker,
    file: captionFile,
  } = usePreviewCaptions(recording.blob, labels.preview, isAudio);
  function showRecording<MediaType extends HTMLMediaElement>(
    media: Readonly<MediaType> | null,
  ): (() => void) | undefined {
    if (!media) return undefined;
    const url = URL.createObjectURL(recording.blob);
    media.setAttribute("src", url);
    return function releaseRecordingUrl() {
      media.removeAttribute("src");
      media.load();
      URL.revokeObjectURL(url);
    };
  }

  return (
    <div className="flex flex-col gap-4">
      {isAudio ? (
        <audio aria-label={labels.preview} controls ref={showRecording} className="mx-4 w-auto">
          <track
            kind="captions"
            label={captionFile?.name ?? "WebVTT"}
            default={Boolean(captionFile)}
            ref={attachCaptions}
          />
        </audio>
      ) : (
        <video
          aria-label={labels.preview}
          controls
          playsInline
          ref={showRecording}
          className="mx-4 max-h-[70vh] rounded-ios-xl bg-black shadow-ios-raised"
        >
          <track
            kind="captions"
            label={captionFile?.name ?? "WebVTT"}
            default={Boolean(captionFile)}
            ref={attachCaptions}
          />
        </video>
      )}
      {captionPicker}
      <IosListSection className="px-0">
        <IosValueRow label={labels.duration} value={formatTime(recording.duration)} />
        <IosValueRow label={labels.size} value={formatBytes(recording.blob.size)} />
        <ListActionRow
          label={`${labels.download} (.${recording.extension})`}
          onClick={function downloadRecording() {
            downloadBlob(recording.blob, `${fileStem}.${recording.extension}`);
          }}
        />
        {children}
        <ListActionRow label={labels.delete} tone="destructive" onClick={onDelete} />
      </IosListSection>
    </div>
  );
}
