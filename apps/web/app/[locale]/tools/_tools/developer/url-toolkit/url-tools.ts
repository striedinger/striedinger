import { hasText } from "../../../../../../lib/values";
export function readUrl(text: string): URL | undefined {
  const trimmed = text.trim();
  if (!trimmed) return undefined;
  for (const candidate of [trimmed, `https://${trimmed}`]) {
    try {
      const url = new URL(candidate);
      if (candidate === trimmed || url.hostname.includes(".")) return url;
    } catch {}
  }
  return undefined;
}

function safeDecode(text: string) {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

const punycodeBase = 36;

function decodePunycodeDigit(codePoint: number) {
  if (codePoint >= 48 && codePoint < 58) return codePoint - 22;
  if (codePoint >= 65 && codePoint < 91) return codePoint - 65;
  if (codePoint >= 97 && codePoint < 123) return codePoint - 97;
  return punycodeBase;
}

function adaptBias(delta: number, pointCount: number, isFirst: boolean) {
  let scaledDelta = isFirst ? Math.floor(delta / 700) : delta >> 1;
  scaledDelta += Math.floor(scaledDelta / pointCount);
  let bias = 0;
  while (scaledDelta > 455) {
    scaledDelta = Math.floor(scaledDelta / 35);
    bias += punycodeBase;
  }
  return bias + Math.floor((36 * scaledDelta) / (scaledDelta + 38));
}

function decodePunycode(input: string): string | undefined {
  const output: number[] = [];
  const basicEnd = input.lastIndexOf("-");
  for (let index = 0; index < Math.max(basicEnd, 0); index += 1) {
    output.push(input.codePointAt(index) ?? 0);
  }
  let codePoint = 128;
  let bias = 72;
  let position = 0;
  let index = basicEnd > 0 ? basicEnd + 1 : 0;
  while (index < input.length) {
    const oldPosition = position;
    let weight = 1;
    for (let threshold = punycodeBase; ; threshold += punycodeBase) {
      if (index >= input.length) return undefined;
      const digit = decodePunycodeDigit(input.codePointAt(index) ?? 0);
      index += 1;
      if (digit >= punycodeBase) return undefined;
      position += digit * weight;
      const limit = threshold <= bias ? 1 : threshold >= bias + 26 ? 26 : threshold - bias;
      if (digit < limit) break;
      weight *= punycodeBase - limit;
    }
    bias = adaptBias(position - oldPosition, output.length + 1, oldPosition === 0);
    codePoint += Math.floor(position / (output.length + 1));
    position %= output.length + 1;
    if (codePoint > 0x10_ff_ff) return undefined;
    output.splice(position, 0, codePoint);
    position += 1;
  }
  return String.fromCodePoint(...output);
}

function toUnicodeHostname(hostname: string) {
  return hostname
    .split(".")
    .map(function decodeLabel(label) {
      return label.toLowerCase().startsWith("xn--")
        ? (decodePunycode(label.slice(4)) ?? label)
        : label;
    })
    .join(".");
}

export interface UrlDetails {
  readonly hash: string;
  readonly host: string;
  readonly hostname: string;
  readonly href: string;
  readonly origin: string;
  readonly params: readonly [string, string][];
  readonly password: string;
  readonly pathname: string;
  readonly port: string;
  readonly protocol: string;
  readonly segments: readonly string[];
  readonly unicodeHostname: string;
  readonly username: string;
}

export function getUrlDetails(url: Readonly<URL>): UrlDetails {
  return {
    hash: safeDecode(url.hash.slice(1)),
    host: url.host,
    hostname: url.hostname,
    href: url.href,
    origin: url.origin,
    params: [...url.searchParams.entries()],
    password: safeDecode(url.password),
    pathname: url.pathname,
    port: url.port,
    protocol: url.protocol.replace(/:$/u, ""),
    segments: url.pathname
      .split("/")
      .filter(Boolean)
      .map(function mapSafeDecode(entryValue) {
        return safeDecode(entryValue);
      }),
    unicodeHostname: toUnicodeHostname(url.hostname),
    username: safeDecode(url.username),
  };
}

const arrayStyles = ["repeat", "brackets", "index", "comma"] as const;

export type ArrayStyle = (typeof arrayStyles)[number];

export function buildQueryString(
  pairs: readonly (readonly [string, string])[],
  arrayStyle: ArrayStyle,
  spaceAsPlus = false,
) {
  function encode(text: string) {
    const encoded = encodeURIComponent(text);
    return spaceAsPlus ? encoded.replaceAll("%20", "+") : encoded;
  }
  const groups = new Map<string, string[]>();
  for (const [key, value] of pairs) groups.set(key, [...(groups.get(key) ?? []), value]);
  const parts: string[] = [];
  for (const [key, values] of groups) {
    if (values.length === 1 || arrayStyle === "repeat") {
      for (const value of values) parts.push(`${encode(key)}=${encode(value)}`);
    } else if (arrayStyle === "comma") {
      parts.push(
        `${encode(key)}=${values
          .map(function mapEncode(entryValue) {
            return encode(entryValue);
          })
          .join(",")}`,
      );
    } else {
      for (const [index, value] of values.entries()) {
        const suffix = arrayStyle === "brackets" ? "[]" : `[${index}]`;
        parts.push(`${encode(key)}${encode(suffix)}=${encode(value)}`);
      }
    }
  }
  return parts.join("&");
}

export function joinUrlAndQuery(base: string, query: string) {
  if (!query) return base;
  const hashIndex = base.indexOf("#");
  const beforeHash = hashIndex === -1 ? base : base.slice(0, hashIndex);
  const fragment = hashIndex === -1 ? "" : base.slice(hashIndex);
  const separator = beforeHash ? (beforeHash.includes("?") ? "&" : "?") : "";
  return `${beforeHash}${separator}${query}${fragment}`;
}

export const utmFields = ["source", "medium", "campaign", "term", "content", "id"] as const;

export type UtmField = (typeof utmFields)[number];

export type UtmValues = Readonly<Record<UtmField, string>>;

export function buildUtmUrl(base: string, values: UtmValues): string | undefined {
  const url = readUrl(base);
  if (!url) return undefined;
  for (const field of utmFields) {
    const value = values[field].trim();
    if (value) url.searchParams.set(`utm_${field}`, value);
  }
  return url.href;
}

export const trackingParameters = [
  "utm_*",
  "fbclid",
  "gclid",
  "gclsrc",
  "gbraid",
  "wbraid",
  "dclid",
  "gad_source",
  "msclkid",
  "twclid",
  "ttclid",
  "li_fat_id",
  "epik",
  "rdt_cid",
  "scid",
  "yclid",
  "ysclid",
  "mc_cid",
  "mc_eid",
  "igshid",
  "igsh",
  "si",
  "ref",
  "ref_src",
  "ref_url",
  "spm",
  "scm",
  "_hsenc",
  "_hsmi",
  "__hssc",
  "__hstc",
  "__hsfp",
  "hsCtaTracking",
  "mkt_tok",
  "_ga",
  "_gl",
  "oly_anon_id",
  "oly_enc_id",
  "vero_id",
  "wickedid",
  "s_cid",
  "pk_*",
  "mtm_*",
  "piwik_*",
  "cmpid",
  "trk",
  "trkCampaign",
] as const;

export function parseParameterList(text: string) {
  return text
    .split(/[\s,]+/u)
    .map(function trimName(name) {
      return name.trim();
    })
    .filter(Boolean);
}

function matchesPattern(name: string, pattern: string) {
  const lowerName = name.toLowerCase();
  const lowerPattern = pattern.toLowerCase();
  return lowerPattern.endsWith("*")
    ? lowerName.startsWith(lowerPattern.slice(0, -1))
    : lowerName === lowerPattern;
}

export function cleanUrl(
  text: string,
  patterns: readonly string[],
): { readonly url: string; readonly removed: readonly string[] } | undefined {
  const url = readUrl(text);
  if (!url) return undefined;
  const removed: string[] = [];
  for (const name of new Set(url.searchParams.keys())) {
    if (
      patterns.some(function matchesName(pattern) {
        return matchesPattern(name, pattern);
      })
    ) {
      removed.push(name);
      url.searchParams.delete(name);
    }
  }
  if (/^[?&]*$/u.test(url.search)) url.search = "";
  return { url: url.href, removed };
}

export interface GithubLocation {
  readonly kind: "repository" | "tree" | "blob";
  readonly owner: string;
  readonly path: string;
  readonly ref: string;
  readonly repo: string;
}

export function parseGithubUrl(text: string): GithubLocation | undefined {
  const trimmed = text.trim();
  const ssh = /^(?:ssh:\/\/)?git@github\.com[:/]([^/]+)\/([^/]+?)(?:\.git)?\/?$/iu.exec(trimmed);
  if (hasText(ssh?.[1]) && hasText(ssh[2]))
    return { kind: "repository", owner: ssh[1], repo: ssh[2], ref: "", path: "" };
  const url = readUrl(trimmed);
  if (!url) return undefined;
  const segments = url.pathname
    .split("/")
    .filter(Boolean)
    .map(function mapSafeDecode(entryValue) {
      return safeDecode(entryValue);
    });
  const host = url.hostname.toLowerCase().replace(/^www\./u, "");
  if (host === "raw.githubusercontent.com") {
    const [owner, repo, ...rest] = segments;
    if (!hasText(owner) || !hasText(repo) || rest.length < 2) return undefined;
    const ref = rest[0] === "refs" && rest[1] === "heads" ? (rest[2] ?? "") : (rest[0] ?? "");
    const pathStart = rest[0] === "refs" && rest[1] === "heads" ? 3 : 1;
    return { kind: "blob", owner, repo, ref, path: rest.slice(pathStart).join("/") };
  }
  if (host !== "github.com") return undefined;
  const [owner, repoSegment, kind, ref, ...pathSegments] = segments;
  if (!hasText(owner) || !hasText(repoSegment)) return undefined;
  const repo = repoSegment.replace(/\.git$/iu, "");
  if ((kind === "tree" || kind === "blob") && hasText(ref)) {
    return { kind, owner, repo, ref, path: pathSegments.join("/") };
  }
  if (kind === "commit" && hasText(ref)) return { kind: "tree", owner, repo, ref, path: "" };
  return { kind: "repository", owner, repo, ref: "", path: "" };
}

function encodePath(path: string) {
  return path
    .split("/")
    .map(function mapEncodeURIComponent(entryValue) {
      return encodeURIComponent(entryValue);
    })
    .join("/");
}

export function getGithubLinks(location: GithubLocation) {
  const { owner, repo, ref, path } = location;
  const repository = `https://github.com/${owner}/${repo}`;
  const archiveRef = ref || "HEAD";
  const encodedRef = encodePath(archiveRef);
  const pathSuffix = path ? `/${encodePath(path)}` : "";
  const folder = path.split("/").slice(0, -1).join("/");
  const folderSuffix = folder ? `/${encodePath(folder)}` : "";
  return {
    repository,
    cloneHttps: `${repository}.git`,
    cloneSsh: `git@github.com:${owner}/${repo}.git`,
    cloneCommand: `git clone ${ref ? `--branch ${ref} ` : ""}${repository}.git`,
    zip: `https://codeload.github.com/${owner}/${repo}/zip/${encodedRef}`,
    tree: `${repository}/tree/${encodedRef}${location.kind === "blob" ? folderSuffix : pathSuffix}`,
    blob: location.kind === "blob" ? `${repository}/blob/${encodedRef}${pathSuffix}` : "",
    raw:
      location.kind === "blob"
        ? `https://raw.githubusercontent.com/${owner}/${repo}/${encodedRef}${pathSuffix}`
        : "",
    jsdelivr:
      location.kind === "blob"
        ? `https://cdn.jsdelivr.net/gh/${owner}/${repo}@${encodedRef}${pathSuffix}`
        : "",
  };
}
