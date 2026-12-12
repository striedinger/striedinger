import { hasText } from "../../../../../../lib/values";
function findImageType(item: ClipboardItem) {
  return item.types.find(function isImage(type) {
    return type.startsWith("image/");
  });
}

export async function readClipboardImage() {
  try {
    const items = await navigator.clipboard.read();
    const item = items.find(function hasImage(entry) {
      return findImageType(entry) !== undefined;
    });
    const type = item ? findImageType(item) : undefined;
    if (!item || !hasText(type)) return null;
    const blob = await item.getType(type);
    return new File([blob], `pasted.${type.slice("image/".length)}`, { type });
  } catch {
    return null;
  }
}
