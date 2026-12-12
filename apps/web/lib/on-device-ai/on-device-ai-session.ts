export function monitorDownload(onProgress: (fraction: number) => void) {
  return function attachDownloadMonitor(monitor: AICreateMonitor) {
    monitor.addEventListener("downloadprogress", function reportProgress(event) {
      onProgress(event.loaded);
    });
  };
}

export async function readStreamedText(
  stream: ReadableStream<string>,
  onText: (text: string) => void,
) {
  let text = "";
  const reader = stream.getReader();
  for (;;) {
    // oxlint-disable-next-line no-await-in-loop
    const { done, value } = await reader.read();
    if (done) return text;
    text += value;
    onText(text);
  }
}

export function isAbortError(error: unknown) {
  return error instanceof DOMException && error.name === "AbortError";
}
