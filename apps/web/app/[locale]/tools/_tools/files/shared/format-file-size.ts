import { getNumberFormat } from "../../../../../../lib/intl-cache";

const units = ["B", "KB", "MB", "GB", "TB"] as const;

/** Formats a byte count with decimal units, such as `1.4 GB`, in the visitor's number format. */
export function formatFileSize(bytes: number, locale: string) {
  let value = bytes;
  let unitIndex = 0;
  while (value >= 1000 && unitIndex < units.length - 1) {
    value /= 1000;
    unitIndex += 1;
  }
  const format = getNumberFormat(locale, { maximumFractionDigits: unitIndex === 0 ? 0 : 1 });
  return `${format.format(value)} ${units[unitIndex] ?? "B"}`;
}
