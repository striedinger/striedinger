export function getBaseName(fileName: string) {
  const dotIndex = fileName.lastIndexOf(".");
  return dotIndex > 0 ? fileName.slice(0, dotIndex) : fileName;
}

export function replaceExtension(fileName: string, extension: string) {
  return `${getBaseName(fileName)}.${extension.replace(/^\./u, "")}`;
}

export function addFileNameSuffix(fileName: string, suffix: string) {
  const dotIndex = fileName.lastIndexOf(".");
  return dotIndex > 0
    ? `${fileName.slice(0, dotIndex)}-${suffix}${fileName.slice(dotIndex)}`
    : `${fileName}-${suffix}`;
}
