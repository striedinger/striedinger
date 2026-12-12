export function singleSearchParam(value: string | readonly string[] | undefined) {
  return typeof value === "string" ? value : value?.[0];
}
