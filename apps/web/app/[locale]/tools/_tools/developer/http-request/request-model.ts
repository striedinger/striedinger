import { createKeyValueRow, getActivePairs, type KeyValueRow } from "../web-shared/key-value-row";

export const httpMethods = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"] as const;

export const bodyTypes = ["none", "json", "form", "multipart", "raw"] as const;

export type BodyType = (typeof bodyTypes)[number];

const authTypes = ["none", "basic", "bearer"] as const;

export type AuthType = (typeof authTypes)[number];

/** The request as the form edits it. */
export interface RequestDraft {
  authType: AuthType;
  body: string;
  bodyType: BodyType;
  formFields: KeyValueRow[];
  headers: KeyValueRow[];
  method: string;
  params: KeyValueRow[];
  password: string;
  token: string;
  url: string;
  username: string;
}

type ResolvedBody =
  | { type: "none" }
  | { type: "text"; text: string; isJson: boolean }
  | { type: "form"; fields: [string, string][] }
  | { type: "multipart"; fields: [string, string][] };

export type ResolvedAuth =
  | { type: "basic"; username: string; password: string }
  | { type: "bearer"; token: string };

/** The request ready to send or to write as code, with its query and defaults applied. */
export interface ResolvedRequest {
  auth: ResolvedAuth | undefined;
  body: ResolvedBody;
  /** User headers plus the content type the body implies, without authorization. */
  headers: [string, string][];
  method: string;
  url: string;
}

export function createEmptyDraft(): RequestDraft {
  return {
    authType: "none",
    body: "",
    bodyType: "none",
    formFields: [createKeyValueRow()],
    headers: [createKeyValueRow("Accept", "application/json")],
    method: "GET",
    params: [createKeyValueRow()],
    password: "",
    token: "",
    url: "https://httpbin.org/get",
    username: "",
  };
}

/** Appends query parameters to a URL, before any fragment. */
export function appendQuery(url: string, pairs: readonly (readonly [string, string])[]) {
  if (pairs.length === 0) return url;
  const query = pairs
    .map(function encodePair([key, value]) {
      return `${encodeURIComponent(key)}=${encodeURIComponent(value)}`;
    })
    .join("&");
  const hashIndex = url.indexOf("#");
  const base = hashIndex === -1 ? url : url.slice(0, hashIndex);
  const fragment = hashIndex === -1 ? "" : url.slice(hashIndex);
  const separator = base.includes("?")
    ? base.endsWith("?") || base.endsWith("&")
      ? ""
      : "&"
    : "?";
  return `${base}${separator}${query}${fragment}`;
}

export function encodeFormFields(fields: [string, string][]) {
  return new URLSearchParams(fields).toString();
}

function hasHeader(headers: readonly (readonly [string, string])[], name: string) {
  return headers.some(function matchesName([headerName]) {
    return headerName.toLowerCase() === name.toLowerCase();
  });
}

function isJsonText(text: string) {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}

export function resolveRequest(draft: RequestDraft): ResolvedRequest {
  const headers = getActivePairs(draft.headers);
  const method = draft.method.trim().toUpperCase() || "GET";
  const body = resolveBody(draft);
  if (body.type === "text" && draft.bodyType === "json" && !hasHeader(headers, "content-type")) {
    headers.push(["Content-Type", "application/json"]);
  }
  if (body.type === "form" && !hasHeader(headers, "content-type")) {
    headers.push(["Content-Type", "application/x-www-form-urlencoded"]);
  }
  return {
    auth: resolveAuth(draft),
    body,
    headers,
    method,
    url: appendQuery(draft.url.trim(), getActivePairs(draft.params)),
  };
}

function resolveBody(draft: RequestDraft): ResolvedBody {
  switch (draft.bodyType) {
    case "none":
      return { type: "none" };
    case "json":
      return { type: "text", text: draft.body, isJson: isJsonText(draft.body) };
    case "raw":
      return { type: "text", text: draft.body, isJson: false };
    case "form":
      return { type: "form", fields: getActivePairs(draft.formFields) };
    case "multipart":
      return { type: "multipart", fields: getActivePairs(draft.formFields) };
  }
}

function resolveAuth(draft: RequestDraft): ResolvedAuth | undefined {
  if (draft.authType === "basic" && (draft.username || draft.password)) {
    return { type: "basic", username: draft.username, password: draft.password };
  }
  if (draft.authType === "bearer" && draft.token.trim()) {
    return { type: "bearer", token: draft.token.trim() };
  }
  return undefined;
}

/** Base64 of UTF-8 text, as HTTP Basic authentication encodes credentials. */
function encodeBase64(text: string) {
  let binary = "";
  for (const byte of new TextEncoder().encode(text)) binary += String.fromCodePoint(byte);
  return btoa(binary);
}

/** The `Authorization` header value for the request's credentials. */
export function getAuthorizationHeader(auth: ResolvedAuth) {
  return auth.type === "basic"
    ? `Basic ${encodeBase64(`${auth.username}:${auth.password}`)}`
    : `Bearer ${auth.token}`;
}

/** Headers including `Authorization`, for clients that have no credential option of their own. */
export function getHeadersWithAuth(request: ResolvedRequest): [string, string][] {
  if (!request.auth || hasHeader(request.headers, "authorization")) return request.headers;
  return [...request.headers, ["Authorization", getAuthorizationHeader(request.auth)]];
}
