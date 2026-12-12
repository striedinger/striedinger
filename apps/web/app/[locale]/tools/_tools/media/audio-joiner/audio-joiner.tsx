"use client";
import type * as React from "react";

import { MusicNoteIcon } from "@workspace/icons/music-note-icon";
import { Text } from "@workspace/ui/components/text";
import { useEffect, useRef, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { AudioClip } from "../shared/audio-clip";
import type { AudioExportSettings } from "../shared/audio-export-settings";
import type { AudioJoinerMessageKey } from "./audio-joiner-messages";
import type { JoinReply, JoinRequest } from "./audio-joiner-worker";
import type { JoinSettings, JoinTransition } from "./join-clips";

import { IosFileDropZone } from "../../../../../../components/ios/ios-file-drop-zone";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";
import { ToolFilePicker } from "../../../../../../components/tools/tool-file-picker";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { processBatch } from "../../../../../../lib/batch";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { getClipDuration } from "../shared/audio-clip";
import { AudioExportSection } from "../shared/audio-export-section";
import {
  defaultAudioExportSettings,
  exportAudioClip,
  exportSampleRates,
} from "../shared/audio-export-settings";
import { decodeAudioFile } from "../shared/decode-audio-file";
import { FloatingActionButton } from "../shared/floating-action-button";
import { formatTime } from "../shared/format-time";
import { ListActionRow } from "../shared/list-action-row";
import { useClipPlayer } from "../shared/use-clip-player";
import { WaveformCanvas } from "../shared/waveform-canvas";
import { JoinerClipRow } from "./joiner-clip-row";

interface AudioJoinerProps {
  readonly messages: ToolMessages<AudioJoinerMessageKey>;
}

interface JoinerItem {
  readonly clip: AudioClip;
  readonly id: number;
  readonly name: string;
}

const acceptedFiles = "audio/*,video/*,.mkv,.flac,.opus,.ogg";

function formatSeconds(value: number) {
  return `${value.toFixed(1)} s`;
}

function getItemId<ItemType extends JoinerItem>(item: Readonly<ItemType>) {
  return item.id;
}
const maximumClips = 30;

export function AudioJoiner({ messages }: AudioJoinerProps): React.JSX.Element {
  const [items, setItems] = useState<JoinerItem[]>([]);
  const [isDecoding, setIsDecoding] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [transition, setTransition] = useState<JoinTransition>("gap");
  const [seconds, setSeconds] = useState(0.5);
  const [normalizeLoudness, setNormalizeLoudness] = useState(false);
  const [sampleRate, setSampleRate] = useState(44_100);
  const [channelCount, setChannelCount] = useState<1 | 2>(2);
  const [exportSettings, setExportSettings] = useState<AudioExportSettings>(
    defaultAudioExportSettings,
  );
  const [result, setResult] = useState<{ readonly clip: AudioClip; readonly key: string } | null>(
    null,
  );
  const [isJoining, setIsJoining] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const workerRef = useRef<Worker | null>(null);
  const nextIdRef = useRef(0);
  const settings: JoinSettings = {
    channelCount,
    normalizeLoudness,
    sampleRate,
    seconds,
    transition,
  };
  const settingsKey = `${items
    .map(function mapGetItemId<EntryValueType extends JoinerItem>(
      entryValue: Readonly<EntryValueType>,
    ) {
      return getItemId(entryValue);
    })
    .join(",")}|${JSON.stringify(settings)}`;
  const currentResult = result?.key === settingsKey ? result.clip : null;
  const player = useClipPlayer(currentResult);

  useEffect(function stopWorkerWhenHidden() {
    return function terminateWorker() {
      workerRef.current?.terminate();
      workerRef.current = null;
      setIsJoining(false);
    };
  }, []);

  async function addFiles(files: readonly File[]) {
    setIsDecoding(true);
    const failures: string[] = [];
    const available = Math.max(0, maximumClips - items.length);
    for await (const file of processBatch(files.slice(0, available))) {
      try {
        const clip = await decodeAudioFile(file);
        nextIdRef.current += 1;
        const item = { clip, id: nextIdRef.current, name: file.name };
        setItems(function append<Item extends JoinerItem>(current: readonly Readonly<Item>[]) {
          return [...current, item];
        });
        if (items.length === 0 && nextIdRef.current === 1) setSampleRate(clip.sampleRate);
      } catch {
        failures.push(formatMessage(messages["{name} could not be read."], { name: file.name }));
      }
    }
    setErrors(failures);
    setIsDecoding(false);
  }

  function moveItem(index: number, offset: -1 | 1) {
    setItems(function reorder<Item extends JoinerItem>(current: readonly Readonly<Item>[]) {
      const next = [...current];
      const [moved] = next.splice(index, 1);
      if (moved) next.splice(index + offset, 0, moved);
      return next;
    });
  }

  function join() {
    player.stop();
    setIsJoining(true);
    workerRef.current ??= new Worker(new URL("./audio-joiner-worker.ts", import.meta.url), {
      type: "module",
    });
    const worker = workerRef.current;
    const id = nextIdRef.current;
    const key = settingsKey;
    const request: JoinRequest = {
      clips: items.map(function selectClip<ItemType extends JoinerItem>(item: Readonly<ItemType>) {
        return item.clip;
      }),
      id,
      settings,
    };
    function handleReply<EventType extends MessageEvent<JoinReply>>(event: Readonly<EventType>) {
      if (event.data.id !== id) return;
      worker.removeEventListener("message", handleReply);
      setIsJoining(false);
      if ("error" in event.data) {
        setErrors([messages["Something went wrong. Try again."]]);
        return;
      }
      setResult({ clip: event.data.clip, key });
    }
    worker.addEventListener("message", handleReply);
    worker.postMessage(request, []);
  }

  async function download() {
    if (!currentResult) return;
    setIsExporting(true);
    try {
      const blob = await exportAudioClip(currentResult, exportSettings);
      downloadBlob(blob, `joined.${exportSettings.format}`);
    } catch {
      setErrors([messages["Something went wrong. Try again."]]);
    } finally {
      setIsExporting(false);
    }
  }

  if (items.length === 0 && !isDecoding) {
    return (
      <>
        <ToolFilePicker
          accept={acceptedFiles}
          multiple
          icon={<MusicNoteIcon />}
          labels={{
            choose: messages["Choose Audio"],
            description:
              messages[
                "Add two or more audio files or videos, put them in order, and join them into one."
              ],
            drop: messages["Drop files to add them"],
            note: messages["Your files stay on this device."],
            title: messages["Join audio files"],
          }}
          onFiles={function add(files) {
            void addFiles(files);
          }}
        />
        {errors.map(function renderError(error) {
          return (
            <Text key={error} role="alert" className="px-4 text-ios-footnote text-ios-red">
              {error}
            </Text>
          );
        })}
      </>
    );
  }

  return (
    <div className="flex flex-col gap-6 pb-24">
      <IosListSection
        className="px-0"
        header={messages.Clips}
        footer={items.length < 2 ? messages["Add at least two files to join them."] : undefined}
      >
        {items.map(function renderItem<ItemType extends JoinerItem>(
          item: Readonly<ItemType>,
          index: number,
        ) {
          return (
            <JoinerClipRow
              key={item.id}
              position={index + 1}
              name={item.name}
              detail={`${formatTime(getClipDuration(item.clip))} · ${item.clip.sampleRate} Hz · ${item.clip.channels.length === 1 ? messages.Mono : messages.Stereo}`}
              canMoveUp={index > 0}
              canMoveDown={index < items.length - 1}
              labels={{
                moveDown: messages["Move Down"],
                moveUp: messages["Move Up"],
                remove: messages.Remove,
              }}
              onMove={function move(offset) {
                moveItem(index, offset);
              }}
              onRemove={function remove() {
                setItems(function removeItem<Item extends JoinerItem>(
                  current: readonly Readonly<Item>[],
                ) {
                  return current.filter(function keep<EntryType extends JoinerItem>(
                    entry: Readonly<EntryType>,
                  ) {
                    return entry.id !== item.id;
                  });
                });
              }}
            />
          );
        })}
        <ListActionRow
          label={messages.Clear}
          tone="destructive"
          onClick={function clear() {
            player.stop();
            setItems([]);
            setResult(null);
          }}
        />
      </IosListSection>
      <div className="flex items-center gap-3 px-4">
        <ToolFileButton
          accept={acceptedFiles}
          multiple
          label={messages["Add More"]}
          onFiles={function add(files) {
            void addFiles(files);
          }}
        />
        {isDecoding ? (
          <Text
            aria-live="polite"
            aria-atomic="true"
            className="text-ios-footnote text-ios-secondary-label"
          >
            {messages["Decoding audio…"]}
          </Text>
        ) : null}
      </div>
      {errors.map(function renderError(error) {
        return (
          <Text key={error} role="alert" className="px-4 text-ios-footnote text-ios-red">
            {error}
          </Text>
        );
      })}
      <section aria-label={messages.Transition} className="flex flex-col gap-2">
        <IosSegmentedControl
          className="mx-4"
          label={messages.Transition}
          value={transition}
          options={[
            { label: messages.Gap, value: "gap" },
            { label: messages.Crossfade, value: "crossfade" },
          ]}
          onChange={setTransition}
        />
        <IosListSection className="px-0">
          <ToolSliderRow
            label={transition === "gap" ? messages["Gap Length"] : messages["Crossfade Length"]}
            min={0}
            max={10}
            step={0.1}
            value={seconds}
            formatValue={formatSeconds}
            onChange={setSeconds}
          />
        </IosListSection>
      </section>
      <IosListSection
        className="px-0"
        header={messages.Output}
        footer={messages["Evens out quiet and loud clips before joining."]}
      >
        <ToolSelectRow
          label={messages["Sample Rate"]}
          value={String(sampleRate)}
          options={exportSampleRates.map(function createOption(rate) {
            return { label: `${rate} Hz`, value: String(rate) };
          })}
          onChange={function changeRate(value) {
            setSampleRate(Number(value));
          }}
        />
        <ToolSelectRow
          label={messages.Channels}
          value={String(channelCount)}
          options={[
            { label: messages.Mono, value: "1" },
            { label: messages.Stereo, value: "2" },
          ]}
          onChange={function changeChannels(value) {
            setChannelCount(value === "1" ? 1 : 2);
          }}
        />
        <IosSwitchRow
          label={messages["Normalize Loudness"]}
          checked={normalizeLoudness}
          onCheckedChange={setNormalizeLoudness}
        />
      </IosListSection>
      <AudioExportSection
        channelCount={channelCount}
        messages={messages}
        originalSampleRate={sampleRate}
        settings={exportSettings}
        showSampleRate={false}
        onChange={setExportSettings}
      />
      {currentResult ? (
        <section aria-label={messages.Joined} className="flex flex-col gap-3">
          <div className="mx-4 h-16 overflow-hidden rounded-ios-sm bg-ios-tertiary-fill">
            <WaveformCanvas channels={currentResult.channels} className="text-ios-tint" />
          </div>
          <IosListSection className="px-0">
            <IosValueRow
              label={messages.Duration}
              value={formatTime(getClipDuration(currentResult))}
            />
            <ListActionRow
              label={player.isPlaying ? messages.Stop : messages.Play}
              onClick={function togglePlayback() {
                if (player.isPlaying) player.stop();
                else player.play(0, getClipDuration(currentResult));
              }}
            />
          </IosListSection>
        </section>
      ) : null}
      <IosFileDropZone
        label={messages["Drop files to add them"]}
        onFiles={function add(files) {
          void addFiles(files);
        }}
      />
      <FloatingActionButton
        disabled={items.length < 2 || isJoining || isDecoding || isExporting}
        label={
          isJoining
            ? messages["Joining…"]
            : isExporting
              ? messages["Exporting…"]
              : currentResult
                ? messages.Download
                : messages.Join
        }
        onClick={function runPrimaryAction() {
          if (currentResult) void download();
          else join();
        }}
      />
    </div>
  );
}
