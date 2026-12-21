import { rm } from "node:fs/promises";

await Promise.all(
  ["jsquash-avif", "pdfjs-dist", "qpdf-run", "onnxruntime-web", "maplibre-gl"].map(
    function clearRuntime(name) {
      return rm(new URL(`../public/vendor/${name}/`, import.meta.url), {
        recursive: true,
        force: true,
      });
    },
  ),
);

await Promise.all([
  import("./sync-image-assets.mts"),
  import("./sync-map-assets.mts"),
  import("./sync-pdf-assets.mts"),
  import("./sync-video-assets.mts"),
]);
