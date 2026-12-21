import { copyFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { readVersion } from "./read-version.mts";

const packageJsonPath = fileURLToPath(import.meta.resolve("maplibre-gl/package.json"));
const MAPLIBRE_VERSION = await readVersion(packageJsonPath);
const packageDirectory = dirname(packageJsonPath);
const outputDirectory = fileURLToPath(
  new URL(`../public/vendor/maplibre-gl/${MAPLIBRE_VERSION}/`, import.meta.url),
);

await mkdir(outputDirectory, { recursive: true });
await Promise.all([
  copyFile(
    join(packageDirectory, "dist/maplibre-gl-worker.mjs"),
    join(outputDirectory, "maplibre-gl-worker.mjs"),
  ),
  copyFile(join(packageDirectory, "LICENSE.txt"), join(outputDirectory, "LICENSE-maplibre-gl.txt")),
]);
