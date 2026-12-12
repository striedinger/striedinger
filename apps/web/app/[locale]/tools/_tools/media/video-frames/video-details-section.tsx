"use client";
import type * as React from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { VideoInfo } from "../shared/read-video-info";
import type { VideoFramesMessageKey } from "./video-frames-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { formatBytes } from "../../../../../../lib/format-bytes";
import { formatTime } from "../shared/format-time";

interface VideoDetailsSectionProps {
  readonly fileSize: number;
  readonly info: VideoInfo;
  readonly messages: ToolMessages<VideoFramesMessageKey>;
}

export function VideoDetailsSection({
  fileSize,
  info,
  messages,
}: VideoDetailsSectionProps): React.JSX.Element {
  return (
    <IosListSection className="px-0" header={messages.Details}>
      <IosValueRow label={messages.Container} value={info.container} />
      <IosValueRow label={messages["MIME Type"]} value={info.mimeType || "—"} />
      <IosValueRow label={messages["Video Codec"]} value={info.videoCodec?.toUpperCase() ?? "—"} />
      <IosValueRow
        label={messages.Resolution}
        value={`${info.displayWidth}×${info.displayHeight}`}
      />
      <IosValueRow
        label={messages["Frame Rate"]}
        value={info.frameRate === null ? "—" : `${info.frameRate.toFixed(2)} fps`}
      />
      <IosValueRow label={messages.Duration} value={formatTime(info.duration)} />
      <IosValueRow
        label={messages.Bitrate}
        value={info.bitrate === null ? "—" : `${Math.round(info.bitrate / 1000)} kbps`}
      />
      {info.rotation === 0 ? null : (
        <IosValueRow label={messages.Rotation} value={`${info.rotation}°`} />
      )}
      <IosValueRow
        label={messages["Audio Codec"]}
        value={info.audioCodec?.toUpperCase() ?? messages["No audio"]}
      />
      {info.audioChannels === null ? null : (
        <IosValueRow label={messages.Channels} value={String(info.audioChannels)} />
      )}
      {info.audioSampleRate === null ? null : (
        <IosValueRow label={messages["Sample Rate"]} value={`${info.audioSampleRate} Hz`} />
      )}
      <IosValueRow label={messages["File Size"]} value={formatBytes(fileSize)} />
    </IosListSection>
  );
}
