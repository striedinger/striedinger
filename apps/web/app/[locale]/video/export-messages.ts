import type {
  CaptionExportMode,
  VideoCaption,
  VideoDetails,
  VideoTrim,
  WatermarkMotion,
  WatermarkSize,
} from "./types";

export interface ExportRequest {
  readonly captionLanguage: string | null;
  readonly captionMode: CaptionExportMode;
  readonly captions: readonly VideoCaption[];
  readonly cover: Blob | null;
  readonly details: VideoDetails;
  readonly exactCuts: boolean;
  readonly file: File;
  readonly kind: "export";
  readonly outputName: string;
  readonly resize: {
    readonly bitrate: number;
    readonly height: number;
    readonly width: number;
  } | null;
  readonly trim: VideoTrim;
  readonly watermark: {
    readonly logo: Blob | null;
    readonly motion: WatermarkMotion;
    readonly opacity: number;
    readonly size: WatermarkSize;
    readonly text: string;
  } | null;
}

export type ExportCommand = ExportRequest | { readonly kind: "cancel" };

export type ExportReply =
  | { readonly kind: "progress"; readonly progress: number }
  | { readonly file: File; readonly kind: "done" }
  | { readonly kind: "canceled" }
  | { readonly kind: "error" };
