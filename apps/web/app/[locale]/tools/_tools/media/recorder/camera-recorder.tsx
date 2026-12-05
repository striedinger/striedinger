"use client";

import { CameraIcon } from "@workspace/icons/camera-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useRef, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { Photo } from "./photo-strip";
import type { RecorderMessageKey } from "./recorder-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { FloatingActionButton } from "../shared/floating-action-button";
import { capturePhoto } from "./capture-photo";
import { DeviceSelectRow } from "./device-select-row";
import { canRecordMedia, getMediaErrorMessageKey, stopStreams } from "./media-error-message";
import { PhotoStrip } from "./photo-strip";
import { RecordingControls } from "./recording-controls";
import { RecordingResult } from "./recording-result";
import { useMediaDevices } from "./use-media-devices";
import { useMediaRecorder } from "./use-media-recorder";

interface CameraRecorderProps {
  messages: ToolMessages<RecorderMessageKey>;
}

const countdownOptions = ["0", "3", "5", "10"] as const;
const burstOptions = ["1", "3", "5"] as const;
const burstIntervalMilliseconds = 350;
const flashMilliseconds = 180;

function wait(milliseconds: number, signal: AbortSignal) {
  return new Promise<void>(function waitForTimer(resolve, reject) {
    const timer = setTimeout(resolve, milliseconds);
    signal.addEventListener(
      "abort",
      function cancelTimer() {
        clearTimeout(timer);
        reject(new DOMException("The capture was cancelled.", "AbortError"));
      },
      { once: true },
    );
  });
}

async function openCamera(cameraId: string, microphoneId: string) {
  const video: MediaTrackConstraints = {
    height: { ideal: 1080 },
    width: { ideal: 1920 },
    ...(cameraId ? { deviceId: { exact: cameraId } } : {}),
  };
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: microphoneId ? { deviceId: { exact: microphoneId } } : true,
      video,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "NotAllowedError") throw error;
    return navigator.mediaDevices.getUserMedia({ video });
  }
}

/** A camera with photos, a countdown, burst shots, and video recording. */
export function CameraRecorder({ messages }: CameraRecorderProps) {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [cameraId, setCameraId] = useState("");
  const [microphoneId, setMicrophoneId] = useState("");
  const [mirror, setMirror] = useState(true);
  const [countdown, setCountdown] = useState<(typeof countdownOptions)[number]>("0");
  const [burst, setBurst] = useState<(typeof burstOptions)[number]>("1");
  const [countdownRemaining, setCountdownRemaining] = useState<number | null>(null);
  const [isFlashing, setIsFlashing] = useState(false);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [error, setError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const isShownRef = useRef(false);
  const cameraRequestRef = useRef(0);
  const photoUrlsRef = useRef<string[]>([]);
  const captureAbortRef = useRef<AbortController | null>(null);
  const cameras = useMediaDevices("videoinput");
  const microphones = useMediaDevices("audioinput");
  const recorder = useMediaRecorder("video");

  useEffect(
    function showPreview() {
      if (videoRef.current) videoRef.current.srcObject = stream;
    },
    [stream],
  );

  useEffect(function releaseWhenHidden() {
    isShownRef.current = true;
    return function releaseCamera() {
      isShownRef.current = false;
      captureAbortRef.current?.abort();
      stopStreams([streamRef.current]);
      streamRef.current = null;
      setStream(null);
    };
  }, []);

  async function startCamera(nextCameraId: string, nextMicrophoneId: string) {
    setError(null);
    if (!canRecordMedia()) {
      setError(messages["Recording isn’t supported in this browser."]);
      return;
    }
    stopStreams([streamRef.current]);
    streamRef.current = null;
    cameraRequestRef.current += 1;
    const request = cameraRequestRef.current;
    try {
      const opened = await openCamera(nextCameraId, nextMicrophoneId);
      if (!isShownRef.current || request !== cameraRequestRef.current) {
        stopStreams([opened]);
        return;
      }
      streamRef.current = opened;
      setStream(opened);
      await Promise.all([cameras.refresh(), microphones.refresh()]);
    } catch (caught) {
      if (request !== cameraRequestRef.current) return;
      setStream(null);
      const key = getMediaErrorMessageKey(caught);
      if (key) setError(messages[key]);
    }
  }

  function addPhoto(blob: Blob) {
    const url = URL.createObjectURL(blob);
    photoUrlsRef.current.push(url);
    setPhotos(function appendPhoto(current) {
      return [...current, { blob, id: Date.now() + current.length, url }];
    });
  }

  function clearPhotos() {
    for (const url of photoUrlsRef.current) URL.revokeObjectURL(url);
    photoUrlsRef.current = [];
    setPhotos([]);
  }

  async function takePhotos() {
    const video = videoRef.current;
    if (!video || captureAbortRef.current) return;
    const controller = new AbortController();
    captureAbortRef.current = controller;
    try {
      for (let remaining = Number(countdown); remaining > 0; remaining -= 1) {
        setCountdownRemaining(remaining);
        // oxlint-disable-next-line no-await-in-loop -- the countdown ticks once per second, in order
        await wait(1000, controller.signal);
      }
      setCountdownRemaining(null);
      for (let shot = 0; shot < Number(burst); shot += 1) {
        if (shot > 0) {
          // oxlint-disable-next-line no-await-in-loop -- burst shots are spaced out in time, in order
          await wait(burstIntervalMilliseconds, controller.signal);
        }
        setIsFlashing(true);
        setTimeout(function endFlash() {
          setIsFlashing(false);
        }, flashMilliseconds);
        // oxlint-disable-next-line no-await-in-loop -- each frame is captured at its own moment
        addPhoto(await capturePhoto(video, mirror));
      }
    } catch {
      setCountdownRemaining(null);
    } finally {
      captureAbortRef.current = null;
    }
  }

  const isRecording = recorder.state !== "idle";
  const isCapturing = countdownRemaining !== null;

  return (
    <div className="flex flex-col gap-6 pb-24">
      {stream ? (
        <div className="relative mx-4 overflow-hidden rounded-ios-xl bg-black shadow-ios-raised">
          <video
            ref={videoRef}
            aria-label={messages["Camera preview"]}
            autoPlay
            muted
            playsInline
            className={cn("aspect-video w-full object-contain", mirror && "-scale-x-100")}
          />
          {countdownRemaining === null ? null : (
            <div
              aria-live="assertive"
              className="absolute inset-0 flex items-center justify-center text-ios-large-title font-bold text-white"
            >
              <span className="flex size-24 items-center justify-center rounded-full bg-black/50 text-6xl tabular-nums">
                {countdownRemaining}
              </span>
            </div>
          )}
          <div
            aria-hidden="true"
            className={cn(
              "pointer-events-none absolute inset-0 bg-white transition-opacity motion-reduce:transition-none",
              isFlashing ? "opacity-90 duration-0" : "opacity-0 duration-300",
            )}
          />
        </div>
      ) : (
        <div className="mx-4 flex aspect-video flex-col items-center justify-center gap-3 rounded-ios-xl bg-ios-grouped-cell text-ios-secondary-label">
          <CameraIcon className="size-10" />
          {error ? (
            <Text role="alert" className="px-6 text-center text-ios-footnote text-ios-red">
              {error}
            </Text>
          ) : null}
        </div>
      )}
      {isRecording ? (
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
          onStop={recorder.stop}
        />
      ) : null}
      {!isRecording && recorder.recording ? (
        <RecordingResult
          fileStem="camera-recording"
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
      {photos.length > 0 ? (
        <PhotoStrip
          photos={photos}
          labels={{
            clear: messages.Clear,
            downloadFailed: messages["Something went wrong. Try again."],
            downloadZip: messages["Download ZIP"],
            photo: messages["Photo {number}"],
            photos: messages.Photos,
            save: messages["Save Photo"],
          }}
          onClear={clearPhotos}
        />
      ) : null}
      <section aria-label={messages.Countdown} className="flex flex-col gap-2">
        <Text as="h2" className="px-5 text-ios-footnote text-ios-secondary-label uppercase">
          {messages.Countdown}
        </Text>
        <IosSegmentedControl
          className="mx-4"
          label={messages.Countdown}
          value={countdown}
          options={countdownOptions.map(function createOption(value) {
            return { label: value === "0" ? messages.Off : `${value} s`, value };
          })}
          onChange={setCountdown}
        />
      </section>
      <IosListSection className="px-0">
        <ToolSelectRow
          label={messages.Burst}
          value={burst}
          options={burstOptions.map(function createOption(value) {
            return {
              label:
                value === "1"
                  ? messages["Single Photo"]
                  : formatMessage(messages["{count} Photos"], { count: value }),
              value,
            };
          })}
          onChange={setBurst}
        />
        <IosSwitchRow label={messages.Mirror} checked={mirror} onCheckedChange={setMirror} />
        {isRecording ? null : (
          <DeviceSelectRow
            label={messages.Camera}
            defaultLabel={messages.Default}
            devices={cameras.devices}
            value={cameraId}
            onChange={function changeCamera(nextCameraId) {
              setCameraId(nextCameraId);
              if (stream) void startCamera(nextCameraId, microphoneId);
            }}
          />
        )}
        {isRecording ? null : (
          <DeviceSelectRow
            label={messages.Microphone}
            defaultLabel={messages.Default}
            devices={microphones.devices}
            value={microphoneId}
            onChange={function changeMicrophone(nextMicrophoneId) {
              setMicrophoneId(nextMicrophoneId);
              if (stream) void startCamera(cameraId, nextMicrophoneId);
            }}
          />
        )}
      </IosListSection>
      {stream && error ? (
        <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
          {error}
        </Text>
      ) : null}
      {stream ? (
        isRecording ? null : (
          <FloatingActionButton
            label={messages["Take Photo"]}
            disabled={isCapturing}
            onClick={function shoot() {
              void takePhotos();
            }}
            secondary={{
              label: messages["Record Video"],
              onClick: function recordVideo() {
                recorder.start(stream);
              },
            }}
          />
        )
      ) : (
        <FloatingActionButton
          label={messages["Turn On Camera"]}
          onClick={function turnOn() {
            void startCamera(cameraId, microphoneId);
          }}
        />
      )}
    </div>
  );
}
