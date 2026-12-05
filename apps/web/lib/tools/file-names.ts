/** The file name without its last extension, such as `photo.final` for `photo.final.jpg`. */
export function getBaseName(fileName: string) {
  const dotIndex = fileName.lastIndexOf(".");
  return dotIndex > 0 ? fileName.slice(0, dotIndex) : fileName;
}

/** Swaps or adds an extension, such as `photo.jpg` → `photo.webp`. */
export function replaceExtension(fileName: string, extension: string) {
  return `${getBaseName(fileName)}.${extension.replace(/^\./, "")}`;
}

/** Adds a suffix before the extension, such as `photo.jpg` → `photo-resized.jpg`. */
export function addFileNameSuffix(fileName: string, suffix: string) {
  const dotIndex = fileName.lastIndexOf(".");
  return dotIndex > 0
    ? `${fileName.slice(0, dotIndex)}-${suffix}${fileName.slice(dotIndex)}`
    : `${fileName}-${suffix}`;
}
