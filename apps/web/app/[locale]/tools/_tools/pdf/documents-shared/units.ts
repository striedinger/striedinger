/** Converts millimeters to PDF points (1/72 inch). */
export function millimetersToPoints(millimeters: number) {
  return (millimeters * 72) / 25.4;
}
