import { getHeadersWithAuth, type ResolvedRequest } from "./request-model";

export interface HttpResponseResult {
  body: string;
  bodyTruncated: boolean;
  contentType: string;
  durationMilliseconds: number;
  headers: [string, string][];
  imageUrl: string | undefined;
  redirectedTo: string | undefined;
  size: number;
  status: number;
  statusText: string;
}

const maximumBodyCharacters = 1_000_000;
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

function isTextual(contentType: string) {
  return /^text\/|json|xml|javascript|ecmascript|x-www-form-urlencoded|svg|yaml|csv|graphql/i.test(
    contentType,
  );
}

/**
 * Sends the request from the browser with `fetch`, without cookies, and reads the response.
 * The browser enforces CORS, so servers that do not allow other origins cannot be read.
 */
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
  const blob = await response.blob();
  const durationMilliseconds = performance.now() - startedAt;
  const contentType = response.headers.get("content-type") ?? blob.type;
  const text = isTextual(contentType) || !contentType ? await blob.text() : "";
  return {
    body: text.slice(0, maximumBodyCharacters),
    bodyTruncated: text.length > maximumBodyCharacters,
    contentType,
    durationMilliseconds,
    headers: [...response.headers.entries()],
    imageUrl: contentType.startsWith("image/") ? URL.createObjectURL(blob) : undefined,
    redirectedTo: response.redirected ? response.url : undefined,
    size: blob.size,
    status: response.status,
    statusText: response.statusText,
  } satisfies HttpResponseResult;
}

/** Indents JSON for reading, or returns the text unchanged when it is not JSON. */
export function prettifyBody(text: string) {
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
}
