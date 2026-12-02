import type { IconImage } from "./icon-design";

import { loadImageBitmap } from "../../../../../../lib/tools/images";

/** Opens an image for drawing at any size; SVGs stay vector so small icons stay crisp. */
export async function loadIconSource(file: File): Promise<IconImage> {
  if (file.type === "image/svg+xml" || file.name.toLowerCase().endsWith(".svg")) {
    const image = await loadSvgImage(file);
    const width = image.naturalWidth || 512;
    const height = image.naturalHeight || 512;
    return { image, width, height, svg: file };
  }
  const bitmap = await loadImageBitmap(file);
  return { image: bitmap, width: bitmap.width, height: bitmap.height };
}

function loadSvgImage(file: File) {
  return new Promise<HTMLImageElement>(function loadImage(resolve, reject) {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.decoding = "async";
    image.addEventListener("load", function finishLoading() {
      URL.revokeObjectURL(url);
      resolve(image);
    });
    image.addEventListener("error", function failLoading() {
      URL.revokeObjectURL(url);
      reject(new Error("The SVG could not be loaded."));
    });
    image.src = url;
  });
}
