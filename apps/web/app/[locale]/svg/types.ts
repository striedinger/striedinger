export interface SvgEditorLabels {
  readonly aiClose: string;
  readonly aiDescribe: string;
  readonly aiPlaceholder: string;
  readonly aiSubmit: string;
  readonly aiTitle: string;
  readonly aiTooLarge: string;
  readonly aiUndo: string;
  readonly background: string;
  readonly copied: string;
  readonly copy: string;
  readonly darkBackground: string;
  readonly details: string;
  readonly description: string;
  readonly dimensions: string;
  readonly downloadSvg: string;
  readonly elements: string;
  readonly emptyPreview: string;
  readonly exportFailed: string;
  readonly exportPng: string;
  readonly fileSize: string;
  readonly gridBackground: string;
  readonly inputLabel: string;
  readonly invalid: string;
  readonly lightBackground: string;
  readonly notSvg: string;
  readonly open: string;
  readonly openFailed: string;
  readonly optimize: string;
  readonly optimizeFailed: string;
  readonly optimized: string;
  readonly alreadyOptimized: string;
  readonly placeholder: string;
  readonly preview: string;
  readonly privacy: string;
  readonly share: string;
  readonly actions: string;
  readonly title: string;
  readonly tooLarge: string;
  readonly valid: string;
}

export type SvgPreviewBackground = "grid" | "light" | "dark";

export type SvgInspection =
  | { readonly status: "empty" }
  | {
      readonly status: "invalid";
      readonly error: string;
      readonly reason: "syntax" | "not-svg" | "too-large";
    }
  | {
      readonly status: "valid";
      readonly byteLength: number;
      readonly elementCount: number;
      readonly height: number | null;
      readonly width: number | null;
    };
