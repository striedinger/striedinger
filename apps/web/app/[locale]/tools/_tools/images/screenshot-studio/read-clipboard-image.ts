function findImageType(item: ClipboardItem) {
  return item.types.find(function isImage(type) {
    return type.startsWith("image/");
  });
}

/** The first image on the clipboard as a file, or `null` when there is none or reading is refused. */
export async function readClipboardImage() {
  try {
    const items = await navigator.clipboard.read();
    const item = items.find(findImageType);
    const type = item ? findImageType(item) : undefined;
    if (!item || !type) return null;
    const blob = await item.getType(type);
    return new File([blob], `pasted.${type.slice("image/".length)}`, { type });
  } catch {
    return null;
  }
}
