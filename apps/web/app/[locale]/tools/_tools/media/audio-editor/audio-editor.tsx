"use client";
import type * as React from "react";

import { MusicNoteIcon } from "@workspace/icons/music-note-icon";
import { Text } from "@workspace/ui/components/text";
import { useEffect, useRef, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { AudioClip } from "../shared/audio-clip";
import type { AudioExportSettings } from "../shared/audio-export-settings";
import type { TimeRange } from "../shared/time-range-scrubber";
import type { AudioEditorMessageKey } from "./audio-editor-messages";
import type { AudioEditReply, AudioEditRequest } from "./audio-editor-worker";
import type { AudioOperation } from "./audio-operations";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { ToolFilePicker } from "../../../../../../components/tools/tool-file-picker";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { getBaseName } from "../../../../../../lib/tools/file-names";
import { hasText } from "../../../../../../lib/values";
import { getClipDuration } from "../shared/audio-clip";
import { AudioExportSection } from "../shared/audio-export-section";
import { defaultAudioExportSettings, exportAudioClip } from "../shared/audio-export-settings";
import { AudioTooLongError, decodeAudioFile, NoAudioError } from "../shared/decode-audio-file";
import { FloatingActionButton } from "../shared/floating-action-button";
import { formatTime } from "../shared/format-time";
import { ListActionRow } from "../shared/list-action-row";
import { MediaFileHeader } from "../shared/media-file-header";
import { TimeRangeScrubber } from "../shared/time-range-scrubber";
import { useClipPlayer } from "../shared/use-clip-player";
import { WaveformCanvas } from "../shared/waveform-canvas";
import { AudioEffectSection } from "./audio-effect-section";

interface AudioEditorProps {
  readonly messages: ToolMessages<AudioEditorMessageKey>;
}

interface HistoryEntry {
  readonly clip: AudioClip;
  readonly id: number;
  readonly label: string;
}

type EditorStatus = "idle" | "decoding" | "applying" | "exporting";

const acceptedFiles = "audio/*,video/*,.mkv,.flac,.opus,.ogg";
const maximumUndoSteps = 6;

export function AudioEditor({ messages }: AudioEditorProps): React.JSX.Element {
  const [file, setFile] = useState<File | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [range, setRange] = useState<TimeRange>({ end: 0, start: 0 });
  const [status, setStatus] = useState<EditorStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [exportSettings, setExportSettings] = useState<AudioExportSettings>(
    defaultAudioExportSettings,
  );
  const workerRef = useRef<Worker | null>(null);
  const requestIdRef = useRef(0);
  const clip = history.at(-1)?.clip ?? null;
  const duration = clip ? getClipDuration(clip) : 0;
  const player = useClipPlayer(clip);
  const isBusy = status !== "idle";

  useEffect(function stopWorkerWhenHidden() {
    return function terminateWorker() {
      workerRef.current?.terminate();
      workerRef.current = null;
      requestIdRef.current += 1;
      setStatus(function settleApplying(current) {
        return current === "applying" ? "idle" : current;
      });
    };
  }, []);

  async function openFile(files: readonly File[]) {
    const [nextFile] = files;
    if (!nextFile) return;
    player.stop();
    requestIdRef.current += 1;
    const request = requestIdRef.current;
    setFile(nextFile);
    setHistory([]);
    setError(null);
    setStatus("decoding");
    try {
      const decoded = await decodeAudioFile(nextFile);
      if (request !== requestIdRef.current) return;
      requestIdRef.current += 1;
      setHistory([{ clip: decoded, id: requestIdRef.current, label: messages["Original file"] }]);
      setRange({ end: getClipDuration(decoded), start: 0 });
    } catch (caught) {
      if (request !== requestIdRef.current) return;
      setError(
        caught instanceof AudioTooLongError
          ? messages["This audio is too long. Choose a file under 20 minutes."]
          : caught instanceof NoAudioError
            ? messages["This file has no audio that can be decoded."]
            : messages["This file could not be read."],
      );
    } finally {
      if (request === requestIdRef.current) setStatus("idle");
    }
  }

  function getWorker() {
    workerRef.current ??= new Worker(new URL("./audio-editor-worker.ts", import.meta.url), {
      type: "module",
    });
    return workerRef.current;
  }

  function applyOperation(operation: AudioOperation, label: string) {
    if (!clip) return;
    player.stop();
    setStatus("applying");
    setError(null);
    requestIdRef.current += 1;
    const id = requestIdRef.current;
    const worker = getWorker();
    const isWholeClip = range.start <= 0.0005 && range.end >= duration - 0.0005;
    const request: AudioEditRequest = {
      clip,
      id,
      operation,
      range: isWholeClip
        ? { end: Number.MAX_SAFE_INTEGER, start: 0 }
        : { end: range.end * clip.sampleRate, start: range.start * clip.sampleRate },
    };
    function handleReply<EventType extends MessageEvent<AudioEditReply>>(
      event: Readonly<EventType>,
    ) {
      if (event.data.id !== id) return;
      worker.removeEventListener("message", handleReply);
      if (id !== requestIdRef.current) return;
      setStatus("idle");
      if ("error" in event.data) {
        setError(messages["Something went wrong. Try again."]);
        return;
      }
      const edited = event.data.clip;
      setHistory(function addEntry<Item extends HistoryEntry>(current: readonly Readonly<Item>[]) {
        const next = [...current, { clip: edited, id, label }];
        const [original] = next;
        return original && next.length > maximumUndoSteps + 1
          ? [original, ...next.slice(-maximumUndoSteps)]
          : next;
      });
      const editedDuration = getClipDuration(edited);
      const keepsLength = Math.abs(editedDuration - duration) < 0.001;
      setRange(keepsLength ? range : { end: editedDuration, start: 0 });
    }
    worker.addEventListener("message", handleReply);
    worker.postMessage(request, []);
  }

  async function exportClip() {
    if (!clip || !file) return;
    player.stop();
    setStatus("exporting");
    setError(null);
    try {
      const blob = await exportAudioClip(clip, exportSettings);
      downloadBlob(blob, `${getBaseName(file.name)}-edited.${exportSettings.format}`);
    } catch {
      setError(messages["Something went wrong. Try again."]);
    } finally {
      setStatus("idle");
    }
  }

  if (!file) {
    return (
      <ToolFilePicker
        accept={acceptedFiles}
        icon={<MusicNoteIcon />}
        labels={{
          choose: messages["Choose Audio"],
          description: messages["Open MP3, WAV, M4A, OGG, FLAC, or a video to edit its sound."],
          drop: messages["Drop a file to open it"],
          note: messages["Your files stay on this device."],
          title: messages["Edit audio or a video's sound"],
        }}
        onFiles={function open(files) {
          void openFile(files);
        }}
      />
    );
  }

  return (
    <div className="flex flex-col gap-6 pb-24">
      <MediaFileHeader
        accept={acceptedFiles}
        chooseLabel={messages["Choose Another"]}
        file={file}
        detail={clip ? formatTime(duration) : undefined}
        onFiles={function open(files) {
          void openFile(files);
        }}
      />
      {status === "decoding" ? (
        <Text
          aria-live="polite"
          aria-atomic="true"
          className="px-4 text-ios-body text-ios-secondary-label"
        >
          {messages["Decoding audio…"]}
        </Text>
      ) : null}
      {hasText(error) ? (
        <Text role="alert" className="px-4 text-ios-footnote text-ios-red">
          {error}
        </Text>
      ) : null}
      {clip ? (
        <>
          <section aria-label={messages.Selection} className="flex flex-col gap-3">
            <TimeRangeScrubber
              duration={duration}
              range={range}
              startLabel={messages["Selection Start"]}
              endLabel={messages["Selection End"]}
              playhead={player.position}
              onChange={setRange}
              onSeek={function playFrom(time) {
                player.play(time, range.end > time ? range.end : duration);
              }}
            >
              <WaveformCanvas channels={clip.channels} className="text-ios-tint" />
            </TimeRangeScrubber>
            <div className="flex flex-wrap items-center justify-between gap-2 px-4">
              <Text
                className="text-ios-footnote text-ios-secondary-label tabular-nums"
                aria-live="polite"
              >
                {formatTime(range.start)} – {formatTime(range.end)} (
                {formatTime(range.end - range.start)})
              </Text>
              <div className="flex gap-2">
                <button
                  type="button"
                  className="flex h-8 items-center rounded-full bg-ios-fill px-3.5 text-ios-subheadline font-semibold text-ios-tint outline-none select-none focus-visible:ring-2 focus-visible:ring-ios-tint/50 active:opacity-60"
                  onClick={function selectAll() {
                    setRange({ end: duration, start: 0 });
                  }}
                >
                  {messages["Select All"]}
                </button>
                <button
                  type="button"
                  className="flex h-8 items-center rounded-full bg-ios-tint px-3.5 text-ios-subheadline font-semibold text-white outline-none select-none focus-visible:ring-2 focus-visible:ring-ios-tint/50 active:opacity-60"
                  onClick={function togglePlayback() {
                    if (player.isPlaying) player.stop();
                    else player.play(range.start, range.end);
                  }}
                >
                  {player.isPlaying ? messages.Stop : messages["Play Selection"]}
                </button>
              </div>
            </div>
          </section>
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="flex flex-col gap-6">
              <AudioEffectSection disabled={isBusy} messages={messages} onApply={applyOperation} />
              <IosListSection className="px-0" header={messages.History}>
                {history.map(function renderEntry<EntryType extends HistoryEntry>(
                  entry: Readonly<EntryType>,
                ) {
                  return (
                    <IosValueRow
                      key={entry.id}
                      label={entry.label}
                      value={formatTime(getClipDuration(entry.clip))}
                    />
                  );
                })}
                <ListActionRow
                  disabled={isBusy || history.length < 2}
                  label={messages.Undo}
                  onClick={function undo() {
                    player.stop();
                    const next = history.slice(0, -1);
                    const previous = next.at(-1)?.clip;
                    setHistory(next);
                    if (previous) setRange({ end: getClipDuration(previous), start: 0 });
                  }}
                />
                <ListActionRow
                  disabled={isBusy || history.length < 2}
                  label={messages.Reset}
                  tone="destructive"
                  onClick={function reset() {
                    player.stop();
                    const original = history[0];
                    if (!original) return;
                    setHistory([original]);
                    setRange({ end: getClipDuration(original.clip), start: 0 });
                  }}
                />
              </IosListSection>
            </div>
            <div className="flex flex-col gap-6">
              <IosListSection className="px-0">
                <IosValueRow label={messages.Duration} value={formatTime(duration)} />
                <IosValueRow label={messages["Sample Rate"]} value={`${clip.sampleRate} Hz`} />
                <IosValueRow label={messages.Channels} value={String(clip.channels.length)} />
              </IosListSection>
              <AudioExportSection
                channelCount={clip.channels.length}
                messages={messages}
                originalSampleRate={clip.sampleRate}
                settings={exportSettings}
                onChange={setExportSettings}
              />
            </div>
          </div>
          {status === "applying" ? (
            <Text
              aria-live="polite"
              aria-atomic="true"
              className="px-4 text-ios-footnote text-ios-secondary-label"
            >
              {messages["Applying…"]}
            </Text>
          ) : null}
        </>
      ) : null}
      <FloatingActionButton
        disabled={!clip || isBusy}
        label={status === "exporting" ? messages["Exporting…"] : messages.Export}
        onClick={function startExport() {
          void exportClip();
        }}
      />
    </div>
  );
}
