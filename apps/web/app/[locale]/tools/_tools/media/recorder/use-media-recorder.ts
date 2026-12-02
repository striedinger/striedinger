"use client";

import { useEffect, useRef, useState } from "react";

import type { RecordingKind } from "./recording-formats";

import { getRecordingExtension, pickRecordingFormat } from "./recording-formats";

export interface Recording {
  blob: Blob;
  duration: number;
  extension: string;
  url: string;
}

type RecorderState = "idle" | "recording" | "paused";

interface ActiveRecording {
  chunks: Blob[];
  elapsedBeforeSegment: number;
  recorder: MediaRecorder;
  segmentStart: number;
}

/**
 * Records a media stream with MediaRecorder in the best format the browser supports, with
 * pause, resume, and an elapsed-time clock. It owns the finished recording's object URL and
 * releases it when the recording is replaced, discarded, or the component unmounts.
 */
export function useMediaRecorder(kind: RecordingKind) {
  const [state, setState] = useState<RecorderState>("idle");
  const [elapsed, setElapsed] = useState(0);
  const [recording, setRecording] = useState<Recording | null>(null);
  const activeRef = useRef<ActiveRecording | null>(null);
  const recordingUrlRef = useRef<string | null>(null);

  useEffect(
    function tickWhileRecording() {
      if (state !== "recording") return;
      const interval = setInterval(function updateElapsed() {
        const active = activeRef.current;
        if (active) {
          setElapsed(
            active.elapsedBeforeSegment + (performance.now() - active.segmentStart) / 1000,
          );
        }
      }, 200);
      return function stopTicking() {
        clearInterval(interval);
      };
    },
    [state],
  );

  useEffect(function releaseOnUnmount() {
    return function stopAndRevoke() {
      const active = activeRef.current;
      activeRef.current = null;
      if (active && active.recorder.state !== "inactive") active.recorder.stop();
      if (recordingUrlRef.current) URL.revokeObjectURL(recordingUrlRef.current);
      recordingUrlRef.current = null;
    };
  }, []);

  function discard() {
    if (recordingUrlRef.current) URL.revokeObjectURL(recordingUrlRef.current);
    recordingUrlRef.current = null;
    setRecording(null);
  }

  function start(stream: MediaStream) {
    discard();
    const format = pickRecordingFormat(kind, function isTypeSupported(mimeType) {
      return MediaRecorder.isTypeSupported(mimeType);
    });
    const recorder = new MediaRecorder(stream, format ? { mimeType: format.mimeType } : {});
    const active: ActiveRecording = {
      chunks: [],
      elapsedBeforeSegment: 0,
      recorder,
      segmentStart: performance.now(),
    };
    recorder.addEventListener("dataavailable", function collectChunk(event) {
      if (event.data.size > 0) active.chunks.push(event.data);
    });
    recorder.addEventListener("stop", function finishRecording() {
      if (activeRef.current !== active) return;
      activeRef.current = null;
      const mimeType = recorder.mimeType === "" ? (format?.mimeType ?? "") : recorder.mimeType;
      const blob = new Blob(active.chunks, { type: mimeType.split(";")[0] ?? "" });
      const url = URL.createObjectURL(blob);
      recordingUrlRef.current = url;
      const duration =
        active.elapsedBeforeSegment +
        (active.segmentStart > 0 ? (performance.now() - active.segmentStart) / 1000 : 0);
      setRecording({ blob, duration, extension: getRecordingExtension(mimeType, kind), url });
      setElapsed(duration);
      setState("idle");
    });
    activeRef.current = active;
    recorder.start(1000);
    setElapsed(0);
    setState("recording");
  }

  function pause() {
    const active = activeRef.current;
    if (active?.recorder.state !== "recording") return;
    active.recorder.pause();
    active.elapsedBeforeSegment += (performance.now() - active.segmentStart) / 1000;
    active.segmentStart = 0;
    setElapsed(active.elapsedBeforeSegment);
    setState("paused");
  }

  function resume() {
    const active = activeRef.current;
    if (active?.recorder.state !== "paused") return;
    active.recorder.resume();
    active.segmentStart = performance.now();
    setState("recording");
  }

  function stop() {
    const active = activeRef.current;
    if (!active || active.recorder.state === "inactive") return;
    active.recorder.stop();
  }

  return { discard, elapsed, pause, recording, resume, start, state, stop };
}
