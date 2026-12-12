export type PdfCompressionMode = "balanced" | "lossless" | "smallest";

export type PdfOperationStage = "preparing" | "decoding" | "compressing" | "comparing";

export interface PdfToolLabels {
  readonly closeSummary: string;
  readonly copySummary: string;
  readonly noText: string;
  readonly summarize: string;
  readonly summaryCopied: string;
  readonly summaryTitle: string;
  readonly sameLanguage: string;
  readonly translate: string;
  readonly translatedFrom: string;
  readonly translation: string;
  readonly translationCopied: string;
  readonly copyTranslation: string;
  readonly balanced: string;
  readonly chooseFile: string;
  readonly compress: string;
  readonly compressionMode: string;
  readonly description: string;
  readonly download: string;
  readonly dropActive: string;
  readonly dropPrompt: string;
  readonly enterPassword: string;
  readonly fileStaysLocal: string;
  readonly incorrectPassword: string;
  readonly loadingPreview: string;
  readonly lossless: string;
  readonly noSmallerResult: string;
  readonly open: string;
  readonly pages: string;
  readonly password: string;
  readonly passwordHelp: string;
  readonly preview: string;
  readonly processing: string;
  readonly quality: string;
  readonly removeLock: string;
  readonly replaceFile: string;
  readonly result: string;
  readonly saved: string;
  readonly smallest: string;
  readonly supported: string;
  readonly title: string;
  readonly unlockComplete: string;
  readonly unsupported: string;
}
