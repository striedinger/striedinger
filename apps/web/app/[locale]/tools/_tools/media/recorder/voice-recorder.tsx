"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useEffect, useRef, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { RecorderMessageKey } from "./recorder-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { hasText } from "../../../../../../lib/values";
import { decodeAudioFile } from "../shared/decode-audio-file";
import { FloatingActionButton } from "../shared/floating-action-button";
import { ListActionRow } from "../shared/list-action-row";
import { encodeWav } from "../shared/wav";
import { DeviceSelectRow } from "./device-select-row";
import { LiveAudioMonitor } from "./live-audio-monitor";
import { canRecordMedia, getMediaErrorMessageKey, stopStreams } from "./media-error-message";
import { RecordingControls } from "./recording-controls";
import { RecordingResult } from "./recording-result";
import { useMediaDevices } from "./use-media-devices";
import { useMediaRecorder } from "./use-media-recorder";

interface VoiceRecorderProps {
  readonly messages: ToolMessages<RecorderMessageKey>;
}

export function VoiceRecorder({ messages }: VoiceRecorderProps): React.JSX.Element {
  const [microphoneId, setMicrophoneId] = useState("");
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isConverting, setIsConverting] = useState(false);
  const streamRef = useRef<MediaStream | null>(null);
  const isShownRef = useRef(false);
  const microphones = useMediaDevices("audioinput");
  const recorder = useMediaRecorder("audio");

  useEffect(function releaseWhenHidden() {
    isShownRef.current = true;
    return function stopMicrophone() {
      isShownRef.current = false;
      stopStreams([streamRef.current]);
      streamRef.current = null;
      setStream(null);
    };
  }, []);

  function releaseMicrophone() {
    stopStreams([streamRef.current]);
    streamRef.current = null;
    setStream(null);
  }

  async function startRecording() {
    setError(null);
    if (!canRecordMedia()) {
      setError(messages["Recording isn’t supported in this browser."]);
      return;
    }
    try {
      const opened = await navigator.mediaDevices.getUserMedia({
        audio: microphoneId ? { deviceId: { exact: microphoneId } } : true,
      });
      if (!isShownRef.current) {
        stopStreams([opened]);
        return;
      }
      streamRef.current = opened;
      setStream(opened);
      recorder.start(opened);
      await microphones.refresh();
    } catch (caught) {
      releaseMicrophone();
      const key = getMediaErrorMessageKey(caught);
      if (key) setError(messages[key]);
    }
  }

  function stopRecording() {
    recorder.stop();
    releaseMicrophone();
  }

  async function downloadWav(blob: Blob) {
    setIsConverting(true);
    setError(null);
    try {
      const clip = await decodeAudioFile(new File([blob], "recording", { type: blob.type }));
      downloadBlob(encodeWav(clip, 16), "voice-recording.wav");
    } catch {
      setError(messages["Something went wrong. Try again."]);
    } finally {
      setIsConverting(false);
    }
  }

  const isActive = recorder.state !== "idle";

  return (
    <div className="flex flex-col gap-6 pb-24">
      {isActive && stream ? (
        <>
          <LiveAudioMonitor
            stream={stream}
            labels={{ level: messages["Input Level"], waveform: messages["Live waveform"] }}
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
          fileStem="voice-recording"
          isAudio
          recording={recorder.recording}
          labels={{
            delete: messages["Delete Recording"],
            download: messages.Download,
            duration: messages.Duration,
            preview: messages["Recording preview"],
            size: messages.Size,
          }}
          onDelete={recorder.discard}
        >
          <ListActionRow
            label={isConverting ? messages["Converting…"] : messages["Download WAV"]}
            disabled={isConverting}
            onClick={function exportWav() {
              if (recorder.recording) void downloadWav(recorder.recording.blob);
            }}
          />
        </RecordingResult>
      ) : null}
      {isActive ? null : (
        <IosListSection
          className="px-0"
          footer={messages["Recordings stay on this device until you download them."]}
        >
          <DeviceSelectRow
            label={messages.Microphone}
            defaultLabel={messages.Default}
            devices={microphones.devices}
            value={microphoneId}
            onChange={setMicrophoneId}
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
          label={messages.Record}
          onClick={function record() {
            void startRecording();
          }}
        />
      )}
    </div>
  );
}
