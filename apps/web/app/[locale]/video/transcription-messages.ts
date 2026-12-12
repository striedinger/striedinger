import type { VideoCaption } from "./types";

export interface TranscriptionRequest {
  end: number;
  file: File;
  id: string;
  kind: "transcribe";
  start: number;
}

export type TranscriptionCommand = TranscriptionRequest | { id: string; kind: "cancel" };

export type TranscriptionReply = { id: string } & (
  | { kind: "download"; progress: number }
  | { kind: "transcribing" }
  | { captions: VideoCaption[]; kind: "done"; language: string | null }
  | { kind: "error"; reason: "no-audio" | "too-long" | "failed" }
);

export const maximumTranscriptionSeconds = 20 * 60;

export const whisperDownloadMegabytes = 45;
