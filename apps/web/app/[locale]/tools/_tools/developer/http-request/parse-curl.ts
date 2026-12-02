import type { BodyType, RequestDraft } from "./request-model";

import { createKeyValueRow } from "../web-shared/key-value-row";

/**
 * Splits a shell command into words the way a POSIX shell would: single and double quotes,
 * `$'…'` strings, backslash escapes, line continuations, and the caret escapes of Windows `cmd`.
 */
export function splitShellWords(command: string) {
  const joined = command.replaceAll(/\\\r?\n|\^\r?\n|`\r?\n/g, " ").replaceAll("\r", "");
  const text = joined.includes('^"') ? joined.replaceAll(/\^([\s\S])/g, "$1") : joined;
  const words: string[] = [];
  let current = "";
  let hasWord = false;
  let index = 0;
  while (index < text.length) {
    const character = text.charAt(index);
    if (/\s/.test(character)) {
      if (hasWord) words.push(current);
      current = "";
      hasWord = false;
      index += 1;
      continue;
    }
    hasWord = true;
    if (character === "'") {
      const end = text.indexOf("'", index + 1);
      if (end === -1) throw new Error("Unclosed quote");
      current += text.slice(index + 1, end);
      index = end + 1;
    } else if (character === "$" && text.charAt(index + 1) === "'") {
      const [value, end] = readAnsiCString(text, index + 2);
      current += value;
      index = end + 1;
    } else if (character === '"') {
      index += 1;
      while (index < text.length && text.charAt(index) !== '"') {
        if (text.charAt(index) === "\\" && /["\\$`]/.test(text.charAt(index + 1))) index += 1;
        current += text.charAt(index);
        index += 1;
      }
      if (index >= text.length) throw new Error("Unclosed quote");
      index += 1;
    } else if (character === "\\") {
      current += text.charAt(index + 1);
      index += 2;
    } else {
      current += character;
      index += 1;
    }
  }
  if (hasWord) words.push(current);
  return words;
}

const ansiEscapes: Readonly<Record<string, string>> = {
  n: "\n",
  r: "\r",
  t: "\t",
  "\\": "\\",
  "'": "'",
  '"': '"',
  "0": "\0",
};

function readAnsiCString(text: string, start: number): [string, number] {
  let value = "";
  let index = start;
  while (index < text.length && text.charAt(index) !== "'") {
    if (text.charAt(index) === "\\") {
      const next = text.charAt(index + 1);
      const hex = /^x([\da-fA-F]{1,2})/.exec(text.slice(index + 1));
      const unicode = /^u([\da-fA-F]{4})/.exec(text.slice(index + 1));
      if (hex?.[1]) {
        value += String.fromCodePoint(Number.parseInt(hex[1], 16));
        index += 1 + hex[0].length;
      } else if (unicode?.[1]) {
        value += String.fromCodePoint(Number.parseInt(unicode[1], 16));
        index += 1 + unicode[0].length;
      } else {
        value += ansiEscapes[next] ?? next;
        index += 2;
      }
    } else {
      value += text.charAt(index);
      index += 1;
    }
  }
  if (index >= text.length) throw new Error("Unclosed quote");
  return [value, index];
}

const valueOptions = new Map<string, string>([
  ["-X", "method"],
  ["--request", "method"],
  ["-H", "header"],
  ["--header", "header"],
  ["-d", "data"],
  ["--data", "data"],
  ["--data-ascii", "data"],
  ["--data-binary", "data"],
  ["--data-raw", "data"],
  ["--data-urlencode", "data-urlencode"],
  ["--json", "json"],
  ["-F", "form"],
  ["--form", "form"],
  ["--form-string", "form"],
  ["-u", "user"],
  ["--user", "user"],
  ["-A", "user-agent"],
  ["--user-agent", "user-agent"],
  ["-e", "referer"],
  ["--referer", "referer"],
  ["-b", "cookie"],
  ["--cookie", "cookie"],
  ["--url", "url"],
  ["--oauth2-bearer", "bearer"],
]);

const ignoredValueOptions = new Set([
  "-o",
  "--output",
  "-m",
  "--max-time",
  "--connect-timeout",
  "-w",
  "--write-out",
  "--retry",
  "-x",
  "--proxy",
  "--cacert",
  "-E",
  "--cert",
  "--key",
  "--resolve",
  "-c",
  "--cookie-jar",
  "-T",
  "--upload-file",
  "-r",
  "--range",
  "--max-redirs",
  "-U",
  "--proxy-user",
  "-K",
  "--config",
  "-D",
  "--dump-header",
]);

const shortFlagsWithValue = new Set([
  "X",
  "H",
  "d",
  "F",
  "u",
  "A",
  "e",
  "b",
  "o",
  "m",
  "w",
  "x",
  "E",
  "c",
  "T",
  "r",
  "U",
  "K",
  "D",
]);

interface CurlParts {
  data: string[];
  formFields: [string, string][];
  forceGet: boolean;
  headers: [string, string][];
  isHead: boolean;
  isJson: boolean;
  method: string | undefined;
  password: string;
  token: string;
  url: string;
  username: string;
}

/**
 * Turns a cURL command into a request draft. Understands the method, headers, every
 * `--data` form, `--json`, `-F` fields, `-u` credentials, `-G`, and common header shortcuts.
 * Throws when the command cannot be read.
 */
export function parseCurlCommand(command: string): RequestDraft {
  const words = splitShellWords(command.trim());
  if (words[0] === "curl" || words[0] === "curl.exe") words.shift();
  const parts: CurlParts = {
    data: [],
    formFields: [],
    forceGet: false,
    headers: [],
    isHead: false,
    isJson: false,
    method: undefined,
    password: "",
    token: "",
    url: "",
    username: "",
  };
  for (let index = 0; index < words.length; index += 1) {
    const word = words[index] ?? "";
    const [option, attachedValue] = splitOption(word);
    const kind = valueOptions.get(option);
    if (kind !== undefined) {
      const value = attachedValue ?? words[(index += 1)];
      if (value === undefined) throw new Error(`Missing value for ${option}`);
      applyOption(parts, kind, value);
    } else if (ignoredValueOptions.has(option)) {
      if (attachedValue === undefined) index += 1;
    } else if (option === "-G" || option === "--get") {
      parts.forceGet = true;
    } else if (option === "-I" || option === "--head") {
      parts.isHead = true;
    } else if (/^-[a-zA-Z]+$/.test(word)) {
      if (word.includes("G")) parts.forceGet = true;
      if (word.includes("I")) parts.isHead = true;
    } else if (!word.startsWith("-") && !parts.url) {
      parts.url = word;
    }
  }
  if (!parts.url) throw new Error("No URL found");
  return createDraft(parts);
}

function splitOption(word: string): [string, string | undefined] {
  if (word.startsWith("--")) {
    const equalsIndex = word.indexOf("=");
    return equalsIndex === -1
      ? [word, undefined]
      : [word.slice(0, equalsIndex), word.slice(equalsIndex + 1)];
  }
  if (/^-[a-zA-Z]/.test(word) && word.length > 2 && shortFlagsWithValue.has(word.charAt(1))) {
    return [word.slice(0, 2), word.slice(2)];
  }
  return [word, undefined];
}

function applyOption(parts: CurlParts, kind: string, value: string) {
  switch (kind) {
    case "method":
      parts.method = value.toUpperCase();
      break;
    case "header": {
      const colonIndex = value.indexOf(":");
      if (colonIndex > 0)
        parts.headers.push([value.slice(0, colonIndex).trim(), value.slice(colonIndex + 1).trim()]);
      break;
    }
    case "data":
      parts.data.push(value);
      break;
    case "data-urlencode":
      parts.data.push(encodeDataUrlencode(value));
      break;
    case "json":
      parts.data.push(value);
      parts.isJson = true;
      break;
    case "form": {
      const equalsIndex = value.indexOf("=");
      if (equalsIndex > 0)
        parts.formFields.push([value.slice(0, equalsIndex), value.slice(equalsIndex + 1)]);
      break;
    }
    case "user": {
      const colonIndex = value.indexOf(":");
      parts.username = colonIndex === -1 ? value : value.slice(0, colonIndex);
      parts.password = colonIndex === -1 ? "" : value.slice(colonIndex + 1);
      break;
    }
    case "user-agent":
      parts.headers.push(["User-Agent", value]);
      break;
    case "referer":
      parts.headers.push(["Referer", value]);
      break;
    case "cookie":
      parts.headers.push(["Cookie", value]);
      break;
    case "url":
      parts.url = value;
      break;
    case "bearer":
      parts.token = value;
      break;
  }
}

function encodeDataUrlencode(value: string) {
  const equalsIndex = value.indexOf("=");
  if (equalsIndex === -1) return encodeURIComponent(value);
  const name = value.slice(0, equalsIndex);
  const content = encodeURIComponent(value.slice(equalsIndex + 1));
  return name ? `${name}=${content}` : content;
}

function findHeader(headers: readonly [string, string][], name: string) {
  return headers.find(function matchesName([headerName]) {
    return headerName.toLowerCase() === name;
  })?.[1];
}

function createDraft(parts: CurlParts): RequestDraft {
  const data = parts.data.join("&");
  const hasBody = parts.data.length > 0 || parts.formFields.length > 0;
  let url = parts.url;
  if (!/^[a-z][\d+.a-z-]*:\/\//i.test(url)) url = `http://${url}`;
  const [baseUrl, params] = splitQuery(url);
  let bodyType: BodyType = "none";
  let body = "";
  let formFields: [string, string][] = [];
  let headers = parts.headers;
  if (parts.forceGet && parts.data.length > 0) {
    params.push(...parseFormBody(data));
  } else if (parts.formFields.length > 0) {
    bodyType = "multipart";
    formFields = parts.formFields;
  } else if (parts.data.length > 0) {
    const contentType = (findHeader(headers, "content-type") ?? "").toLowerCase();
    if (parts.isJson || contentType.includes("json") || (!contentType && looksLikeJson(data))) {
      bodyType = "json";
      body = formatJsonIfPossible(data);
      if (parts.isJson && !findHeader(headers, "accept"))
        headers = [...headers, ["Accept", "application/json"]];
    } else if (
      (!contentType || contentType.includes("x-www-form-urlencoded")) &&
      /^[^=&]+=[^&]*(?:&[^=&]+=[^&]*)*$/.test(data)
    ) {
      bodyType = "form";
      formFields = parseFormBody(data);
    } else {
      bodyType = "raw";
      body = data;
    }
  }
  if (bodyType === "json" || bodyType === "form") {
    const expected = bodyType === "json" ? "application/json" : "application/x-www-form-urlencoded";
    headers = headers.filter(function keepUnlessImplied([name, value]) {
      return !(name.toLowerCase() === "content-type" && value.toLowerCase() === expected);
    });
  }
  const method = parts.isHead
    ? "HEAD"
    : (parts.method ?? (hasBody && !parts.forceGet ? "POST" : "GET"));
  return {
    authType: parts.token ? "bearer" : parts.username ? "basic" : "none",
    body,
    bodyType,
    formFields: toRows(formFields),
    headers: toRows(headers),
    method,
    params: toRows(params),
    password: parts.password,
    token: parts.token,
    url: baseUrl,
    username: parts.username,
  };
}

function toRows(pairs: readonly [string, string][]) {
  return pairs.length === 0
    ? [createKeyValueRow()]
    : pairs.map(function toRow([key, value]) {
        return createKeyValueRow(key, value);
      });
}

function splitQuery(url: string): [string, [string, string][]] {
  const hashIndex = url.indexOf("#");
  const withoutHash = hashIndex === -1 ? url : url.slice(0, hashIndex);
  const queryIndex = withoutHash.indexOf("?");
  if (queryIndex === -1) return [url, []];
  const fragment = hashIndex === -1 ? "" : url.slice(hashIndex);
  return [
    withoutHash.slice(0, queryIndex) + fragment,
    parseFormBody(withoutHash.slice(queryIndex + 1)),
  ];
}

function parseFormBody(text: string): [string, string][] {
  return [...new URLSearchParams(text).entries()];
}

function looksLikeJson(text: string) {
  const trimmed = text.trim();
  return /^[[{]/.test(trimmed);
}

function formatJsonIfPossible(text: string) {
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
}
