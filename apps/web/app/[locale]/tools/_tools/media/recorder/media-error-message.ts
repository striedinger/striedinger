import type { RecorderMessageKey } from "./recorder-messages";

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

export function canRecordMedia() {
  return typeof MediaRecorder === "function" && typeof navigator.mediaDevices === "object";
}

export function stopStreams(streams: readonly Readonly<MediaStream | null>[]) {
  for (const stream of streams) {
    for (const track of stream?.getTracks() ?? []) track.stop();
  }
}
