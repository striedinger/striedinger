export function hasContent(node: unknown) {
  return node !== null && node !== undefined && node !== false && node !== "" && node !== 0;
}
