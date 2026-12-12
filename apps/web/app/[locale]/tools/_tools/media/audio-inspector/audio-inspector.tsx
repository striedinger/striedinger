"use client";
import type * as React from "react";

import { MusicNoteIcon } from "@workspace/icons/music-note-icon";
import { Image } from "@workspace/ui/components/image";
import { Text } from "@workspace/ui/components/text";
import { useEffect, useRef, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { AudioInspectorMessageKey } from "./audio-inspector-messages";
import type { InspectorReply, InspectorRequest } from "./inspector-worker";
import type { LoudnessStats } from "./loudness";
import type { AudioMetadata, AudioTags } from "./read-audio-metadata";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { ToolFilePicker } from "../../../../../../components/tools/tool-file-picker";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { formatBytes } from "../../../../../../lib/format-bytes";
import { getBaseName } from "../../../../../../lib/tools/file-names";
import { hasText, ownKeys } from "../../../../../../lib/values";
import { AudioTooLongError, decodeAudioFile, NoAudioError } from "../shared/decode-audio-file";
import { formatTime } from "../shared/format-time";
import { ListActionRow } from "../shared/list-action-row";
import { MediaFileHeader } from "../shared/media-file-header";
import { readAudioMetadata } from "./read-audio-metadata";
import { WaveformImageSection } from "./waveform-image-section";

interface AudioInspectorProps {
  readonly messages: ToolMessages<AudioInspectorMessageKey>;
}

interface Analysis {
  readonly levels: Readonly<Float32Array>;
  readonly loudness: LoudnessStats;
}

const acceptedFiles = "audio/*,video/*,.mkv,.flac,.opus,.ogg";
const levelCount = 4000;

const tagLabelKeys = {
  album: "Album",
  artist: "Artist",
  comment: "Comment",
  genre: "Genre",
  title: "Title",
  track: "Track",
  year: "Year",
} as const satisfies Record<keyof AudioTags, AudioInspectorMessageKey>;

function formatDecibels(value: number, unit: string) {
  return Number.isFinite(value) ? `${value.toFixed(1)} ${unit}` : "−∞";
}

function analyzeInWorker<RequestType extends InspectorRequest>(
  worker: Readonly<Worker>,
  request: Readonly<RequestType>,
) {
  return new Promise<InspectorReply>(function waitForReply(resolve) {
    function handleReply<EventType extends MessageEvent<InspectorReply>>(
      event: Readonly<EventType>,
    ) {
      if (event.data.id !== request.id) return;
      worker.removeEventListener("message", handleReply);
      resolve(event.data);
    }
    worker.addEventListener("message", handleReply);
    worker.postMessage(
      request,
      request.channels.map(function transferBuffer<ChannelType extends Float32Array>(
        channel: Readonly<ChannelType>,
      ) {
        return channel.buffer;
      }),
    );
  });
}

export function AudioInspector({ messages }: AudioInspectorProps): React.JSX.Element {
  const [file, setFile] = useState<File | null>(null);
  const [metadata, setMetadata] = useState<AudioMetadata | null>(null);
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [status, setStatus] = useState<"idle" | "reading" | "measuring">("idle");
  const [error, setError] = useState<string | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const requestIdRef = useRef(0);

  useEffect(function stopWorkerWhenHidden() {
    return function terminateWorker() {
      workerRef.current?.terminate();
      workerRef.current = null;
      requestIdRef.current += 1;
      setStatus("idle");
    };
  }, []);

  useEffect(
    function releaseCoverUrl() {
      return function revokeCoverUrl() {
        if (hasText(coverUrl)) URL.revokeObjectURL(coverUrl);
      };
    },
    [coverUrl],
  );

  async function openFile(files: readonly File[]) {
    const [nextFile] = files;
    if (!nextFile) return;
    requestIdRef.current += 1;
    const id = requestIdRef.current;
    setFile(nextFile);
    setMetadata(null);
    setAnalysis(null);
    setCoverUrl(null);
    setError(null);
    setStatus("reading");
    try {
      const read = await readAudioMetadata(nextFile);
      if (id !== requestIdRef.current) return;
      setMetadata(read);
      setCoverUrl(read.cover ? URL.createObjectURL(read.cover) : null);
      setStatus("measuring");
      const clip = await decodeAudioFile(nextFile);
      if (id !== requestIdRef.current) return;
      workerRef.current ??= new Worker(new URL("./inspector-worker.ts", import.meta.url), {
        type: "module",
      });
      const request: InspectorRequest = {
        channels: clip.channels,
        id,
        levelCount,
        sampleRate: clip.sampleRate,
      };
      const reply = await analyzeInWorker(workerRef.current, request);
      if (id !== requestIdRef.current) return;
      setStatus("idle");
      if ("error" in reply) setError(messages["This file could not be read."]);
      else setAnalysis({ levels: reply.levels, loudness: reply.loudness });
    } catch (caught) {
      if (id !== requestIdRef.current) return;
      setStatus("idle");
      setError(
        caught instanceof AudioTooLongError
          ? messages["This audio is too long. Choose a file under 20 minutes."]
          : caught instanceof NoAudioError
            ? messages["This file has no audio that can be decoded."]
            : messages["This file could not be read."],
      );
    }
  }

  if (!file) {
    return (
      <ToolFilePicker
        accept={acceptedFiles}
        icon={<MusicNoteIcon />}
        labels={{
          choose: messages["Choose Audio"],
          description:
            messages["See its format, tags, and loudness, and save its waveform as an image."],
          drop: messages["Drop a file to open it"],
          note: messages["Your files stay on this device."],
          title: messages["Inspect an audio file"],
        }}
        onFiles={function open(files) {
          void openFile(files);
        }}
      />
    );
  }

  const tagEntries = metadata
    ? ownKeys(tagLabelKeys).flatMap(function toEntry(key) {
        const value = metadata.tags[key];
        return hasText(value) ? [{ key, value }] : [];
      })
    : [];

  return (
    <div className="flex flex-col gap-6 pb-10">
      <MediaFileHeader
        accept={acceptedFiles}
        chooseLabel={messages["Choose Another"]}
        file={file}
        detail={metadata ? formatTime(metadata.duration) : undefined}
        onFiles={function open(files) {
          void openFile(files);
        }}
      />
      {status === "idle" ? null : (
        <Text
          aria-live="polite"
          aria-atomic="true"
          className="px-4 text-ios-footnote text-ios-secondary-label"
        >
          {status === "reading" ? messages["Reading…"] : messages["Measuring loudness…"]}
        </Text>
      )}
      {hasText(error) ? (
        <Text role="alert" className="px-4 text-ios-footnote text-ios-red">
          {error}
        </Text>
      ) : null}
      {metadata ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="flex flex-col gap-6">
            {hasText(coverUrl) ? (
              <IosListSection className="px-0" header={messages["Cover Art"]}>
                <li className="flex justify-center p-4">
                  <Image
                    src={coverUrl}
                    alt={messages["Cover Art"]}
                    className="size-48 rounded-ios-lg shadow-ios-raised"
                    imageClassName="size-full object-cover"
                  />
                </li>
                <ListActionRow
                  label={messages["Save Cover"]}
                  onClick={function saveCover() {
                    if (!metadata.cover) return;
                    const extension =
                      metadata.cover.type.split("/")[1]?.replace("jpeg", "jpg") ?? "jpg";
                    downloadBlob(metadata.cover, `${getBaseName(file.name)}-cover.${extension}`);
                  }}
                />
              </IosListSection>
            ) : null}
            <IosListSection className="px-0" header={messages.Tags}>
              {tagEntries.length === 0 ? (
                <IosValueRow label={messages["Tag Format"]} value={messages["No tags"]} />
              ) : (
                <>
                  {tagEntries.map(function renderTag(entry: {
                    readonly key:
                      | "title"
                      | "track"
                      | "comment"
                      | "artist"
                      | "album"
                      | "genre"
                      | "year";
                    readonly value: string;
                  }) {
                    return (
                      <IosValueRow
                        key={entry.key}
                        label={messages[tagLabelKeys[entry.key]]}
                        value={entry.value}
                      />
                    );
                  })}
                  {hasText(metadata.tagFormat) ? (
                    <IosValueRow label={messages["Tag Format"]} value={metadata.tagFormat} />
                  ) : null}
                </>
              )}
            </IosListSection>
          </div>
          <div className="flex flex-col gap-6">
            <IosListSection className="px-0" header={messages.Format}>
              <IosValueRow label={messages.Container} value={metadata.container} />
              <IosValueRow
                label={messages["MIME Type"]}
                value={metadata.mimeType || "—"}
                monospaceValue
              />
              <IosValueRow label={messages.Codec} value={metadata.codec ?? "—"} />
              <IosValueRow label={messages.Duration} value={formatTime(metadata.duration)} />
              <IosValueRow
                label={messages["Sample Rate"]}
                value={metadata.sampleRate === null ? "—" : `${metadata.sampleRate} Hz`}
              />
              <IosValueRow
                label={messages.Channels}
                value={metadata.channelCount === null ? "—" : String(metadata.channelCount)}
              />
              <IosValueRow
                label={messages.Bitrate}
                value={
                  metadata.bitrate === null ? "—" : `${Math.round(metadata.bitrate / 1000)} kbps`
                }
              />
              <IosValueRow label={messages["File Size"]} value={formatBytes(file.size)} />
              {metadata.hasVideo ? (
                <IosValueRow label={messages["Also has video"]} value="✓" />
              ) : null}
            </IosListSection>
            {analysis ? (
              <IosListSection
                className="px-0"
                header={messages.Loudness}
                footer={
                  messages[
                    "Integrated loudness follows ITU-R BS.1770, the measure streaming services normalize to."
                  ]
                }
              >
                <IosValueRow
                  label={messages.Peak}
                  value={formatDecibels(analysis.loudness.peakDecibels, "dBFS")}
                />
                <IosValueRow
                  label={messages.RMS}
                  value={formatDecibels(analysis.loudness.rmsDecibels, "dBFS")}
                />
                <IosValueRow
                  label={messages["Integrated Loudness"]}
                  value={formatDecibels(analysis.loudness.integratedLufs, "LUFS")}
                />
              </IosListSection>
            ) : null}
          </div>
        </div>
      ) : null}
      {analysis ? (
        <section aria-label={messages["Waveform Image"]} className="flex flex-col gap-4">
          <Text
            as="h2"
            className="px-5 text-ios-subheadline font-semibold text-ios-secondary-label"
          >
            {messages["Waveform Image"]}
          </Text>
          <WaveformImageSection
            fileStem={getBaseName(file.name)}
            levels={analysis.levels}
            messages={messages}
          />
        </section>
      ) : null}
    </div>
  );
}
