export interface NumberWordsLanguage {
  cardinal: (value: number) => string;
  digit: (digit: number) => string;
  point: string;
  minus: string;
  ordinal: (value: number) => string | null;
}
