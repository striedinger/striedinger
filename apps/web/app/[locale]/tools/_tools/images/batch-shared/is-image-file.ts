const imageExtensions = /\.(?:png|jpe?g|webp|gif|bmp|avif|svg|ico|tiff?)$/iu;

export function isImageFile(file: File) {
  return file.type.startsWith("image/") || imageExtensions.test(file.name);
}
