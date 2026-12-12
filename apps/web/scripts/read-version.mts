import { readFile } from "node:fs/promises";
export async function readVersion(path: string) {
  const value: unknown = JSON.parse(await readFile(path, "utf8"));
  if (
    typeof value !== "object" ||
    !value ||
    !("version" in value) ||
    typeof value.version !== "string"
  )
    throw new TypeError("Invalid package version");
  return value.version;
}
