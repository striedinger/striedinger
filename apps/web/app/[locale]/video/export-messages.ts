import type {
  CaptionExportMode,
  VideoCaption,
  VideoDetails,
  VideoTrim,
  WatermarkMotion,
  WatermarkSize,
} from "./types";

export interface ExportRequest {
  captionLanguage: string | null;
  captionMode: CaptionExportMode;
  captions: VideoCaption[];
  cover: Blob | null;
  details: VideoDetails;
  exactCuts: boolean;
  file: File;
  kind: "export";
  outputName: string;
  resize: { bitrate: number; height: number; width: number } | null;
  trim: VideoTrim;
  watermark: {
    logo: Blob | null;
    motion: WatermarkMotion;
    opacity: number;
    size: WatermarkSize;
    text: string;
  } | null;
}

export type ExportCommand = ExportRequest | { kind: "cancel" };

export type ExportReply =
  | { kind: "progress"; progress: number }
  | { file: File; kind: "done" }
  | { kind: "canceled" }
  | { kind: "error" };
