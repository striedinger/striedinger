/** Counts characters as Unicode code points, the way JSON Schema measures string length. */
export function countCodePoints(text: string) {
  let count = 0;
  for (
    let index = 0;
    index < text.length;
    index += (text.codePointAt(index) ?? 0) > 0xff_ff ? 2 : 1
  ) {
    count += 1;
  }
  return count;
}
