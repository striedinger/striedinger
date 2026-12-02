import type { RecorderMessageKey } from "./recorder-messages";

/** The message for a failed getUserMedia, getDisplayMedia, or MediaRecorder call. */
export function getMediaErrorMessageKey(error: unknown): RecorderMessageKey | null {
  if (!(error instanceof DOMException)) return "Something went wrong. Try again.";
  switch (error.name) {
    case "AbortError": {
      return null;
    }
    case "NotAllowedError":
    case "SecurityError": {
      return "Access was denied. Allow it in your browser’s site settings.";
    }
    case "NotFoundError":
    case "OverconstrainedError": {
      return "No device was found.";
    }
    case "NotReadableError": {
      return "The device is in use by another app.";
    }
    case "NotSupportedError": {
      return "Recording isn’t supported in this browser.";
    }
    default: {
      return "Something went wrong. Try again.";
    }
  }
}

/** Whether this browser can record media at all. */
export function canRecordMedia() {
  return typeof MediaRecorder === "function" && typeof navigator.mediaDevices === "object";
}

/** Stops every track of the given streams so the camera, microphone, or screen share turns off. */
export function stopStreams(streams: readonly (MediaStream | null)[]) {
  for (const stream of streams) {
    for (const track of stream?.getTracks() ?? []) track.stop();
  }
}
