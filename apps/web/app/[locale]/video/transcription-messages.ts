import type { VideoCaption } from "./types";

export interface TranscriptionRequest {
  readonly end: number;
  readonly file: File;
  readonly id: string;
  readonly kind: "transcribe";
  readonly start: number;
}

export type TranscriptionCommand =
  | TranscriptionRequest
  | { readonly id: string; readonly kind: "cancel" };

export type TranscriptionReply = { readonly id: string } & (
  | { readonly kind: "download"; readonly progress: number }
  | { readonly kind: "transcribing" }
  | { readonly captions: VideoCaption[]; readonly kind: "done"; readonly language: string | null }
  | { readonly kind: "error"; readonly reason: "no-audio" | "too-long" | "failed" }
);

export const maximumTranscriptionSeconds = 20 * 60;

export const whisperDownloadMegabytes = 45;
