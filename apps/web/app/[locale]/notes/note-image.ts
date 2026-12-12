const maximumImageDimension = 1600;
const thumbnailDimension = 160;
const maximumImageBytes = 25 * 1024 * 1024;

function readFileAsDataUrl(file: Blob): Promise<string> {
  return new Promise(function readFile(resolve, reject) {
    const reader = new FileReader();
    reader.addEventListener("load", function resolveDataUrl() {
      resolve(typeof reader.result === "string" ? reader.result : "");
    });
    reader.addEventListener("error", function rejectDataUrl() {
      reject(reader.error ?? new Error("Image could not be read"));
    });
    reader.readAsDataURL(file);
  });
}

export interface PreparedNoteImage {
  readonly source: string;
  readonly thumbnail: string | null;
}

async function prepareNoteImage(file: File): Promise<PreparedNoteImage | null> {
  if (!file.type.startsWith("image/") || file.size > maximumImageBytes) return null;
  if (file.type === "image/gif" || typeof createImageBitmap === "undefined") {
    return { source: await readFileAsDataUrl(file), thumbnail: null };
  }
  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(file);
    const keepsTransparency = file.type === "image/png" || file.type === "image/webp";
    const type = keepsTransparency ? "image/webp" : "image/jpeg";
    const [image, thumbnail] = await Promise.all([
      encodeScaled(bitmap, maximumImageDimension, type, 0.84),
      encodeScaled(bitmap, thumbnailDimension, type, 0.72),
    ]);
    return {
      source: image ? await readFileAsDataUrl(image) : await readFileAsDataUrl(file),
      thumbnail: thumbnail ? await readFileAsDataUrl(thumbnail) : null,
    };
  } catch {
    return { source: await readFileAsDataUrl(file), thumbnail: null };
  } finally {
    bitmap?.close();
  }
}

function encodeScaled(
  bitmap: ImageBitmap,
  maximumDimension: number,
  type: string,
  quality: number,
) {
  const scale = Math.min(1, maximumDimension / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) return Promise.resolve(null);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise<Blob | null>(function encodeImage(resolve) {
    canvas.toBlob(resolve, type, quality);
  });
}

export function prepareNoteImageOrSkip(file: File): Promise<PreparedNoteImage | null> {
  return prepareNoteImage(file).catch(function skipUnreadableImage() {
    return null;
  });
}
