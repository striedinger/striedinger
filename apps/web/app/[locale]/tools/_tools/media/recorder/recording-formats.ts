export type RecordingKind = "audio" | "video";

interface RecordingFormat {
  extension: string;
  mimeType: string;
}

const candidateFormats: Readonly<Record<RecordingKind, readonly RecordingFormat[]>> = {
  audio: [
    { extension: "webm", mimeType: "audio/webm;codecs=opus" },
    { extension: "ogg", mimeType: "audio/ogg;codecs=opus" },
    { extension: "m4a", mimeType: "audio/mp4;codecs=mp4a.40.2" },
    { extension: "m4a", mimeType: "audio/mp4" },
    { extension: "webm", mimeType: "audio/webm" },
  ],
  video: [
    { extension: "webm", mimeType: "video/webm;codecs=vp9,opus" },
    { extension: "webm", mimeType: "video/webm;codecs=vp8,opus" },
    { extension: "webm", mimeType: "video/webm" },
    { extension: "mp4", mimeType: "video/mp4;codecs=avc1,mp4a.40.2" },
    { extension: "mp4", mimeType: "video/mp4" },
  ],
};

/**
 * The best format MediaRecorder supports for a recording: WebM where the browser can write it,
 * otherwise MP4, as in Safari. Returns `null` when none of the known formats is supported, in
 * which case the browser picks its own.
 */
export function pickRecordingFormat(
  kind: RecordingKind,
  isTypeSupported: (mimeType: string) => boolean,
): RecordingFormat | null {
  return (
    candidateFormats[kind].find(function isSupported(format) {
      return isTypeSupported(format.mimeType);
    }) ?? null
  );
}

/** The file extension for a recorded MIME type, such as `mp4` for `video/mp4;codecs=avc1`. */
export function getRecordingExtension(mimeType: string, kind: RecordingKind) {
  const [type = ""] = mimeType.split(";");
  if (type === "video/mp4") return "mp4";
  if (type === "audio/mp4") return "m4a";
  if (type.endsWith("/ogg")) return "ogg";
  if (type === "video/x-matroska") return "mkv";
  if (type.endsWith("/webm")) return "webm";
  return kind === "audio" ? "m4a" : "mp4";
}
