"use client";

import type { ReactNode } from "react";

import type { Recording } from "./use-media-recorder";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { formatBytes } from "../../../../../../lib/format-bytes";
import { formatTime } from "../shared/format-time";
import { ListActionRow } from "../shared/list-action-row";

interface RecordingResultProps {
  /** Extra actions, such as a WAV export for voice recordings. */
  children?: ReactNode;
  fileStem: string;
  isAudio: boolean;
  labels: {
    delete: string;
    download: string;
    duration: string;
    preview: string;
    size: string;
  };
  onDelete: () => void;
  recording: Recording;
}

/** Plays back a finished recording, with its details and download actions. */
export function RecordingResult({
  children,
  fileStem,
  isAudio,
  labels,
  onDelete,
  recording,
}: RecordingResultProps) {
  return (
    <div className="flex flex-col gap-4">
      {isAudio ? (
        // oxlint-disable-next-line jsx-a11y/media-has-caption -- a person's own voice recording has no captions to offer
        <audio aria-label={labels.preview} controls src={recording.url} className="mx-4 w-auto" />
      ) : (
        // oxlint-disable-next-line jsx-a11y/media-has-caption -- a person's own screen or camera recording has no captions to offer
        <video
          aria-label={labels.preview}
          controls
          playsInline
          src={recording.url}
          className="mx-4 max-h-[70vh] rounded-ios-xl bg-black shadow-ios-raised"
        />
      )}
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
