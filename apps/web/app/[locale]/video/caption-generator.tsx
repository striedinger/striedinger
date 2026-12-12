"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useEffect, useEffectEvent, useRef, useState } from "react";

import type {
  IosIntelligenceStatus,
  OnDeviceAiLabels,
} from "../../../components/ios/ios-intelligence-card";
import type { TranscriptionCommand, TranscriptionReply } from "./transcription-messages";
import type { VideoCaption, VideoEditorLabels, VideoTrim } from "./types";

import { IosIntelligenceCard } from "../../../components/ios/ios-intelligence-card";
import { getDisplayNames } from "../../../lib/intl-cache";
import { hasText } from "../../../lib/values";
import { toLanguageTag } from "./caption-language";

interface CaptionGeneratorProps {
  readonly aiLabels: OnDeviceAiLabels;
  readonly file: File;
  readonly labels: VideoEditorLabels;
  readonly locale: string;
  readonly onCaptions: (captions: readonly VideoCaption[], language: string | null) => void;
  readonly onClose: () => void;
  readonly trim: VideoTrim;
}

function describeLanguage(whisperCode: string, locale: string) {
  try {
    return (
      getDisplayNames(locale, { type: "language" }).of(toLanguageTag(whisperCode)) ?? whisperCode
    );
  } catch {
    return whisperCode;
  }
}

let transcriptionWorker: Worker | null = null;

function getTranscriptionWorker() {
  transcriptionWorker ??= new Worker(new URL("./transcribe-worker.ts", import.meta.url), {
    type: "module",
  });
  return transcriptionWorker;
}

export function CaptionGenerator({
  aiLabels,
  file,
  labels,
  locale,
  onCaptions,
  onClose,
  trim,
}: CaptionGeneratorProps): React.JSX.Element {
  const [status, setStatus] = useState<IosIntelligenceStatus>({ kind: "working" });
  const [message, setMessage] = useState<string | null>(null);
  const hasFinishedRef = useRef(false);

  const startTranscription = useEffectEvent(function transcribe() {
    const worker = getTranscriptionWorker();
    const id = crypto.randomUUID();
    function send(command: TranscriptionCommand) {
      worker.postMessage(command, []);
    }
    function handleReply<EventType extends { readonly data: TranscriptionReply }>(
      event: Readonly<EventType>,
    ) {
      const reply = event.data;
      if (reply.id !== id) return;
      if (reply.kind === "download") {
        setStatus(
          reply.progress < 1
            ? { kind: "downloading", progress: reply.progress }
            : { kind: "working" },
        );
        return;
      }
      if (reply.kind === "transcribing") {
        setStatus({ kind: "working" });
        setMessage(labels.listening);
        return;
      }
      worker.removeEventListener("message", handleReply);
      worker.removeEventListener("error", handleCrash);
      hasFinishedRef.current = true;
      if (reply.kind === "done") {
        setStatus({ kind: "done" });
        if (reply.captions.length === 0) {
          setMessage(labels.noSpeech);
          return;
        }
        setMessage(
          hasText(reply.language)
            ? labels.detectedLanguage.replace(
                "{language}",
                describeLanguage(reply.language, locale),
              )
            : null,
        );
        onCaptions(reply.captions, reply.language);
        return;
      }
      setStatus(reply.reason === "failed" ? { kind: "error" } : { kind: "done" });
      setMessage(
        reply.reason === "no-audio"
          ? labels.noAudio
          : reply.reason === "too-long"
            ? labels.tooLongToTranscribe
            : null,
      );
    }
    function handleCrash() {
      worker.removeEventListener("message", handleReply);
      worker.removeEventListener("error", handleCrash);
      hasFinishedRef.current = true;
      worker.terminate();
      if (transcriptionWorker === worker) transcriptionWorker = null;
      setStatus({ kind: "error" });
      setMessage(null);
    }
    worker.addEventListener("message", handleReply);
    worker.addEventListener("error", handleCrash);
    send({ end: trim.end, file, id, kind: "transcribe", start: trim.start });
    return function stopTranscription() {
      worker.removeEventListener("message", handleReply);
      worker.removeEventListener("error", handleCrash);
      send({ id, kind: "cancel" });
    };
  });

  useEffect(function transcribeUntilFinished(): (() => void) | undefined {
    if (hasFinishedRef.current) return undefined;
    return startTranscription();
  }, []);

  return (
    <IosIntelligenceCard
      closeLabel={labels.cancel}
      labels={aiLabels}
      onClose={onClose}
      status={status}
      title={labels.generateCaptions}
    >
      {hasText(message) ? (
        <Text className="text-ios-subheadline text-ios-secondary-label">{message}</Text>
      ) : null}
    </IosIntelligenceCard>
  );
}
