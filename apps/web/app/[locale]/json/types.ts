type JsonPrimitive = boolean | null | number | string;
export type JsonValue =
  | JsonPrimitive
  | readonly JsonValue[]
  | { readonly [key: string]: JsonValue };

export function isJsonArray(value: JsonValue | undefined): value is readonly JsonValue[] {
  return Array.isArray(value);
}

export interface JsonToolLabels {
  readonly aiClose: string;
  readonly aiCopied: string;
  readonly aiCopy: string;
  readonly aiPlaceholder: string;
  readonly aiSchema: string;
  readonly aiSubmit: string;
  readonly aiTitle: string;
  readonly collapseAll: string;
  readonly collapseValue: string;
  readonly description: string;
  readonly emptyPreview: string;
  readonly expandAll: string;
  readonly expandValue: string;
  readonly inputLabel: string;
  readonly invalid: string;
  readonly placeholder: string;
  readonly preview: string;
  readonly privacy: string;
  readonly title: string;
  readonly valid: string;
  readonly tooLarge: string;
  readonly tooComplex: string;
}

export type JsonParseResult =
  | { readonly status: "empty" }
  | { readonly status: "invalid"; readonly error: string; readonly reason?: "syntax" | "too-large" }
  | { readonly status: "valid"; readonly value: JsonValue; readonly previewable?: boolean };
