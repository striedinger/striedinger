export async function copyText(text: string) {
  try {
    const clipboard = navigator.clipboard as Clipboard | undefined;
    if (!clipboard) return false;
    if (typeof clipboard.writeText === "function") {
      await clipboard.writeText(text);
    } else {
      const contents = new Blob([text], { type: "text/plain" });
      await clipboard.write([new ClipboardItem({ "text/plain": contents })]);
    }
    return true;
  } catch {
    return false;
  }
}
