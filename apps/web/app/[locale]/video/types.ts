export interface VideoEditorLabels {
  readonly about: string;
  readonly addCaption: string;
  readonly addLogo: string;
  readonly cancel: string;
  readonly captionBurned: string;
  readonly captionMode: string;
  readonly captions: string;
  readonly captionText: string;
  readonly captionTrack: string;
  readonly chooseAnother: string;
  readonly chooseVideo: string;
  readonly cover: string;
  readonly coverFooter: string;
  readonly deleteCaption: string;
  readonly description: string;
  readonly details: string;
  readonly detectedLanguage: string;
  readonly downloadCaptions: string;
  readonly dropActive: string;
  readonly dropPrompt: string;
  readonly duration: string;
  readonly exactCuts: string;
  readonly exactCutsFooter: string;
  readonly export: string;
  readonly exportFailed: string;
  readonly exporting: string;
  readonly exportSize: string;
  readonly fileSize: string;
  readonly format: string;
  readonly frameRate: string;
  readonly framesPerSecond: string;
  readonly generateCaptions: string;
  readonly generateFooter: string;
  readonly listening: string;
  readonly logoInvalid: string;
  readonly noAudio: string;
  readonly noCaptions: string;
  readonly noSpeech: string;
  readonly openFailed: string;
  readonly original: string;
  readonly pause: string;
  readonly play: string;
  readonly playhead: string;
  readonly privacy: string;
  readonly removeLocation: string;
  readonly removeLocationFooter: string;
  readonly removeLogo: string;
  readonly replaceLogo: string;
  readonly resolution: string;
  readonly saveCoverImage: string;
  readonly saveVideo: string;
  readonly selected: string;
  readonly sizeLarge: string;
  readonly sizeMedium: string;
  readonly sizeSmall: string;
  readonly supported: string;
  readonly title: string;
  readonly tooLongToTranscribe: string;
  readonly trim: string;
  readonly trimEnd: string;
  readonly trimStart: string;
  readonly unsupported: string;
  readonly useCurrentFrame: string;
  readonly videoDescription: string;
  readonly videoTitle: string;
  readonly watermark: string;
  readonly watermarkFixed: string;
  readonly watermarkFooter: string;
  readonly watermarkMotion: string;
  readonly watermarkMoving: string;
  readonly watermarkOpacity: string;
  readonly watermarkPlaceholder: string;
  readonly watermarkSize: string;
  readonly watermarkText: string;
}

export interface VideoCaption {
  readonly end: number;
  readonly id: string;
  readonly start: number;
  readonly text: string;
}

export type CaptionExportMode = "track" | "burned";

export type WatermarkMotion = "hop" | "fixed";
export type WatermarkSize = "small" | "medium" | "large";

export interface WatermarkLogo {
  readonly blob: Blob;
  readonly height: number;
  readonly id: string;
  readonly width: number;
}

export interface VideoWatermark {
  readonly logo: WatermarkLogo | null;
  readonly motion: WatermarkMotion;
  readonly opacity: number;
  readonly size: WatermarkSize;
  readonly text: string;
}

export interface VideoTrim {
  readonly end: number;
  readonly start: number;
}

export interface VideoDetails {
  readonly description: string;
  readonly removeLocation: boolean;
  readonly title: string;
}

export interface VideoInfo {
  readonly audioBitrate: number | null;
  readonly audioCodec: string | null;
  readonly description: string;
  readonly duration: number;
  readonly frameRate: number | null;
  readonly hasAudio: boolean;
  readonly hasLocation: boolean;
  readonly height: number;
  readonly title: string;
  readonly videoCodec: string | null;
  readonly width: number;
}
