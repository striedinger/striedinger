"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useEffect, useRef, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { RecorderMessageKey } from "./recorder-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { hasText } from "../../../../../../lib/values";
import { FloatingActionButton } from "../shared/floating-action-button";
import { canRecordMedia, getMediaErrorMessageKey, stopStreams } from "./media-error-message";
import { RecordingControls } from "./recording-controls";
import { RecordingResult } from "./recording-result";
import { useMediaRecorder } from "./use-media-recorder";

interface ScreenRecorderProps {
  readonly messages: ToolMessages<RecorderMessageKey>;
}

interface ScreenSession {
  readonly audioContext: AudioContext | null;
  readonly display: MediaStream;
  readonly microphone: MediaStream | null;
}

function mixAudio(display: Readonly<MediaStream>, microphone: Readonly<MediaStream | null>) {
  const sources = [display, microphone].filter(function hasAudio(stream): stream is MediaStream {
    return Boolean(stream && stream.getAudioTracks().length > 0);
  });
  if (sources.length < 2) {
    return {
      audioContext: null,
      tracks: sources.flatMap(function flatMapGetAudioTracks<EntryValueType extends MediaStream>(
        entryValue: Readonly<EntryValueType>,
      ) {
        return getAudioTracks(entryValue);
      }),
    };
  }
  const audioContext = new AudioContext();
  const destination = audioContext.createMediaStreamDestination();
  for (const stream of sources) audioContext.createMediaStreamSource(stream).connect(destination);
  return { audioContext, tracks: destination.stream.getAudioTracks() };
}

function getAudioTracks(stream: Readonly<MediaStream>) {
  return stream.getAudioTracks();
}

export function ScreenRecorder({ messages }: ScreenRecorderProps): React.JSX.Element {
  const [includeMicrophone, setIncludeMicrophone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<MediaStream | null>(null);
  const sessionRef = useRef<ScreenSession | null>(null);
  const previewRef = useRef<HTMLVideoElement>(null);
  const recorder = useMediaRecorder("video");

  useEffect(
    function showPreview() {
      if (previewRef.current) previewRef.current.srcObject = preview;
    },
    [preview],
  );

  useEffect(function releaseWhenHidden() {
    return function releaseSession() {
      setPreview(null);
      const session = sessionRef.current;
      sessionRef.current = null;
      if (!session) return;
      stopStreams([session.display, session.microphone]);
      void session.audioContext?.close();
    };
  }, []);

  function endSession() {
    const session = sessionRef.current;
    sessionRef.current = null;
    setPreview(null);
    if (!session) return;
    stopStreams([session.display, session.microphone]);
    void session.audioContext?.close();
  }

  function stopRecording() {
    recorder.stop();
    endSession();
  }

  async function startRecording() {
    setError(null);
    if (!canRecordMedia() || typeof navigator.mediaDevices.getDisplayMedia !== "function") {
      setError(messages["Recording isn’t supported in this browser."]);
      return;
    }
    let display: MediaStream | null = null;
    let microphone: MediaStream | null = null;
    try {
      display = await navigator.mediaDevices.getDisplayMedia({
        audio: true,
        video: { frameRate: { ideal: 30 } },
      });
      if (includeMicrophone) {
        microphone = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true },
        });
      }
      const { audioContext, tracks } = mixAudio(display, microphone);
      sessionRef.current = { audioContext, display, microphone };
      const recorded = new MediaStream([...display.getVideoTracks(), ...tracks]);
      for (const track of display.getVideoTracks()) {
        track.addEventListener("ended", stopRecording, { once: true });
      }
      recorder.start(recorded);
      setPreview(display);
    } catch (caught) {
      stopStreams([display, microphone]);
      sessionRef.current = null;
      const key = getMediaErrorMessageKey(caught);
      if (key) setError(messages[key]);
    }
  }

  const isActive = recorder.state !== "idle";

  return (
    <div className="flex flex-col gap-6 pb-24">
      {isActive ? (
        <>
          <video
            ref={previewRef}
            aria-label={messages["Screen preview"]}
            autoPlay
            muted
            playsInline
            className="mx-4 max-h-[60vh] rounded-ios-xl bg-black shadow-ios-raised"
          />
          <RecordingControls
            elapsed={recorder.elapsed}
            state={recorder.state === "paused" ? "paused" : "recording"}
            labels={{
              pause: messages.Pause,
              paused: messages.Paused,
              recording: messages.Recording,
              resume: messages.Resume,
              stop: messages["Stop Recording"],
            }}
            onPause={recorder.pause}
            onResume={recorder.resume}
            onStop={stopRecording}
          />
        </>
      ) : null}
      {!isActive && recorder.recording ? (
        <RecordingResult
          fileStem="screen-recording"
          isAudio={false}
          recording={recorder.recording}
          labels={{
            delete: messages["Delete Recording"],
            download: messages.Download,
            duration: messages.Duration,
            preview: messages["Recording preview"],
            size: messages.Size,
          }}
          onDelete={recorder.discard}
        />
      ) : null}
      {isActive ? null : (
        <IosListSection
          className="px-0"
          header={messages["Record your screen"]}
          footer={
            messages[
              "Share a screen, window, or tab. Its sound is included when the browser offers it."
            ]
          }
        >
          <IosSwitchRow
            label={messages["Include Microphone"]}
            checked={includeMicrophone}
            onCheckedChange={setIncludeMicrophone}
          />
        </IosListSection>
      )}
      {hasText(error) ? (
        <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
          {error}
        </Text>
      ) : null}
      {isActive ? null : (
        <FloatingActionButton
          label={messages["Choose What to Share"]}
          onClick={function share() {
            void startRecording();
          }}
        />
      )}
    </div>
  );
}
