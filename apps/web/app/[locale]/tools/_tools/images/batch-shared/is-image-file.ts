const imageExtensions = /\.(?:png|jpe?g|webp|gif|bmp|avif|svg|ico|tiff?)$/i;

/** Whether a file looks like an image the browser may decode. */
export function isImageFile(file: File) {
  return file.type.startsWith("image/") || imageExtensions.test(file.name);
}
