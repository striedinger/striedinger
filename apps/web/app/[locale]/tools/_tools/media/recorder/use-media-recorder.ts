"use client";

import { useEffect, useRef, useState } from "react";

import type { RecordingKind } from "./recording-formats";

import { getRecordingExtension, pickRecordingFormat } from "./recording-formats";

export interface Recording {
  readonly blob: Blob;
  readonly duration: number;
  readonly extension: string;
}

type RecorderState = "idle" | "recording" | "paused";

interface ActiveRecording {
  readonly chunks: Blob[];
  elapsedBeforeSegment: number;
  readonly recorder: MediaRecorder;
  segmentStart: number;
}

export function useMediaRecorder(kind: RecordingKind) {
  const [state, setState] = useState<RecorderState>("idle");
  const [elapsed, setElapsed] = useState(0);
  const [recording, setRecording] = useState<Recording | null>(null);
  const activeRef = useRef<ActiveRecording | null>(null);

  useEffect(
    function tickWhileRecording(): (() => void) | undefined {
      if (state !== "recording") return undefined;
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

  useEffect(function finishWhenHidden() {
    return function finishRecording() {
      const active = activeRef.current;
      if (active && active.recorder.state !== "inactive") active.recorder.stop();
    };
  }, []);

  function discard() {
    setRecording(null);
  }

  function start(stream: Readonly<MediaStream>) {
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
    recorder.addEventListener("dataavailable", function collectChunk<
      EventType extends BlobEvent,
    >(event: Readonly<EventType>) {
      if (event.data.size > 0) active.chunks.push(event.data);
    });
    recorder.addEventListener("stop", function finishRecording() {
      if (activeRef.current !== active) return;
      activeRef.current = null;
      const mimeType = recorder.mimeType === "" ? (format?.mimeType ?? "") : recorder.mimeType;
      const blob = new Blob(active.chunks, { type: mimeType.split(";")[0] ?? "" });
      const duration =
        active.elapsedBeforeSegment +
        (active.segmentStart > 0 ? (performance.now() - active.segmentStart) / 1000 : 0);
      setRecording({ blob, duration, extension: getRecordingExtension(mimeType, kind) });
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
