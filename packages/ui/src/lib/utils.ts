import { createCn } from "cnfast";

const iosTextStyles = new Set([
  "ios-large-title",
  "ios-title1",
  "ios-title2",
  "ios-title3",
  "ios-body",
  "ios-callout",
  "ios-subheadline",
  "ios-footnote",
  "ios-caption1",
  "ios-caption2",
]);

function isIosTextStyle(value: string) {
  return iosTextStyles.has(value);
}

export const cn = createCn({ extend: { theme: { text: [isIosTextStyle] } } });

export type ReadonlyValue<T> = T extends object ? Readonly<T> : T;
