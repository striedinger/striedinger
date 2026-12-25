export async function readBodyWithinLimit<RequestType extends Request>(
  request: Readonly<RequestType>,
  maximumBytes: number,
): Promise<string | undefined> {
  if (Number(request.headers.get("content-length") ?? "0") > maximumBytes) return undefined;
  if (!request.body) return "";
  const decoder = new TextDecoder();
  let receivedBytes = 0;
  let text = "";
  for await (const chunk of request.body) {
    receivedBytes += chunk.byteLength;
    if (receivedBytes > maximumBytes) return undefined;
    text += decoder.decode(chunk, { stream: true });
  }
  return text + decoder.decode();
}
