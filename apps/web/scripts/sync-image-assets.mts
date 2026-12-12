import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { readVersion } from "./read-version.mts";

const packageDirectory = dirname(fileURLToPath(import.meta.resolve("@jsquash/avif")));
const AVIF_VERSION = await readVersion(join(packageDirectory, "package.json"));
const outputDirectory = fileURLToPath(
  new URL(`../public/vendor/jsquash-avif/${AVIF_VERSION}/`, import.meta.url),
);

const workerSource = await readFile(
  new URL("./assets/avif-codec-worker.mts", import.meta.url),
  "utf8",
);
await mkdir(outputDirectory, { recursive: true });
await Promise.all([
  writeFile(
    join(outputDirectory, "worker.js"),
    stripTypeScriptTypes(workerSource)
      .replaceAll("@jsquash/avif/codec/enc/", "./")
      .replaceAll("@jsquash/avif/", "./"),
  ),
  copyFile(join(packageDirectory, "codec/enc/avif_enc.js"), join(outputDirectory, "avif_enc.js")),
  copyFile(
    join(packageDirectory, "codec/enc/avif_enc.wasm"),
    join(outputDirectory, "avif_enc.wasm"),
  ),
  copyFile(join(packageDirectory, "meta.js"), join(outputDirectory, "meta.js")),
  copyFile(join(packageDirectory, "utils.js"), join(outputDirectory, "utils.js")),
  copyFile(join(packageDirectory, "LICENSE"), join(outputDirectory, "LICENSE.txt")),
]);
