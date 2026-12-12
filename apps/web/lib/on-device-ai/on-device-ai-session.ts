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
  for await (const value of stream) {
    text += value;
    onText(text);
  }
  return text;
}

export function isAbortError(error: unknown) {
  return error instanceof DOMException && error.name === "AbortError";
}
