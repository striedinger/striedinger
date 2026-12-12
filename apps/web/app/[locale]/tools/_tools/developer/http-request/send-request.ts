import { getHeadersWithAuth, type ResolvedRequest } from "./request-model";

export interface HttpResponseResult {
  body: string;
  bodyTruncated: boolean;
  contentType: string;
  durationMilliseconds: number;
  headers: [string, string][];
  image: Blob | undefined;
  redirectedTo: string | undefined;
  size: number;
  status: number;
  statusText: string;
}

const maximumBodyCharacters = 1_000_000;
const maximumBodyBytes = 25 * 1_048_576;
const timeoutMilliseconds = 30_000;

function createBody(request: ResolvedRequest) {
  if (request.method === "GET" || request.method === "HEAD") return undefined;
  const { body } = request;
  switch (body.type) {
    case "none":
      return undefined;
    case "text":
      return body.text;
    case "form":
      return new URLSearchParams(body.fields);
    case "multipart": {
      const formData = new FormData();
      for (const [name, value] of body.fields) formData.append(name, value);
      return formData;
    }
  }
}

async function readLimitedBody(response: Response, maximumBytes: number) {
  const type = response.headers.get("content-type") ?? "";
  if (!response.body) return { blob: new Blob([], { type }), truncated: false };
  const reader = response.body.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  for (;;) {
    // oxlint-disable-next-line no-await-in-loop
    const { done, value } = await reader.read();
    if (done) return { blob: new Blob(chunks, { type }), truncated: false };
    const remaining = maximumBytes - size;
    if (value.byteLength > remaining) {
      chunks.push(value.slice(0, remaining));
      // oxlint-disable-next-line no-await-in-loop
      await reader.cancel();
      return { blob: new Blob(chunks, { type }), truncated: true };
    }
    chunks.push(value);
    size += value.byteLength;
  }
}

function isTextual(contentType: string) {
  return /^text\/|json|xml|javascript|ecmascript|x-www-form-urlencoded|svg|yaml|csv|graphql/i.test(
    contentType,
  );
}

export async function sendRequest(request: ResolvedRequest, signal: AbortSignal) {
  const headers = new Headers();
  for (const [name, value] of getHeadersWithAuth(request)) {
    try {
      headers.append(name, value);
    } catch {}
  }
  const timeoutSignal = AbortSignal.any([signal, AbortSignal.timeout(timeoutMilliseconds)]);
  const body = createBody(request);
  const startedAt = performance.now();
  const response = await fetch(request.url, {
    method: request.method,
    headers,
    credentials: "omit",
    cache: "no-store",
    redirect: "follow",
    signal: timeoutSignal,
    ...(body === undefined ? {} : { body }),
  });
  const { blob, truncated } = await readLimitedBody(response, maximumBodyBytes);
  const durationMilliseconds = performance.now() - startedAt;
  const contentType = response.headers.get("content-type") ?? "";
  const text = isTextual(contentType) || !contentType ? await blob.text() : "";
  return {
    body: text.slice(0, maximumBodyCharacters),
    bodyTruncated: truncated || text.length > maximumBodyCharacters,
    contentType,
    durationMilliseconds,
    headers: [...response.headers.entries()],
    image: contentType.startsWith("image/") && !truncated ? blob : undefined,
    redirectedTo: response.redirected ? response.url : undefined,
    size: blob.size,
    status: response.status,
    statusText: response.statusText,
  } satisfies HttpResponseResult;
}

export function prettifyBody(text: string) {
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
}
