/** How one language spells numbers. Integers stay below 10¹⁵, so `number` holds them exactly. */
export interface NumberWordsLanguage {
  cardinal: (value: number) => string;
  /** Digits after the decimal point, read one at a time. */
  digit: (digit: number) => string;
  /** Joins the integer and decimal words, such as `point` or `coma`. */
  point: string;
  minus: string;
  /** Returns null above the range this language's ordinals are supported for. */
  ordinal: (value: number) => string | null;
}
