export interface NumberWordsLanguage {
  readonly cardinal: (value: number) => string;
  readonly digit: (digit: number) => string;
  readonly point: string;
  readonly minus: string;
  readonly ordinal: (value: number) => string | null;
}
