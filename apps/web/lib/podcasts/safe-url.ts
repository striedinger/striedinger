export function safeHttpUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : "";
  } catch {
    return "";
  }
}

export function safeHttpsUrl(value: string) {
  const url = safeHttpUrl(value);
  return url.startsWith("https:") ? url : "";
}
