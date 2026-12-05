import { formatIpv4, parseIpv4, parseIpv4AnyFormat } from "./ipv4";

const allBits = (BigInt(1) << BigInt(128)) - BigInt(1);

/**
 * Reads an IPv6 address as a 128-bit integer. Accepts `::` compression, an embedded IPv4
 * tail, surrounding brackets, and a zone such as `%eth0`, which is ignored.
 */
export function parseIpv6(text: string) {
  const address = text
    .trim()
    .replace(/^\[(.*)\]$/, "$1")
    .replace(/%.*$/, "")
    .toLowerCase();
  if (!address || /[^\d.:a-f]/.test(address)) return undefined;
  const halves = address.split("::");
  if (halves.length > 2) return undefined;
  const head = parseGroups(halves[0] ?? "");
  const tail = halves.length === 2 ? parseGroups(halves[1] ?? "") : [];
  if (!head || !tail) return undefined;
  const groupCount = head.length + tail.length;
  if (halves.length === 2 ? groupCount > 7 : groupCount !== 8) return undefined;
  const groups = [...head, ...Array.from({ length: 8 - groupCount }, getZero), ...tail];
  return groups.reduce(function appendGroup(total, group) {
    return (total << BigInt(16)) | BigInt(group);
  }, BigInt(0));
}

function getZero() {
  return 0;
}

function parseGroups(text: string) {
  if (!text) return [];
  const parts = text.split(":");
  const groups: number[] = [];
  for (const [index, part] of parts.entries()) {
    if (part.includes(".")) {
      const ipv4 = index === parts.length - 1 ? parseIpv4(part) : undefined;
      if (ipv4 === undefined) return undefined;
      groups.push(Math.floor(ipv4 / 65_536), ipv4 % 65_536);
    } else if (/^[\da-f]{1,4}$/.test(part)) {
      groups.push(Number.parseInt(part, 16));
    } else {
      return undefined;
    }
  }
  return groups;
}

function getGroups(value: bigint) {
  return Array.from({ length: 8 }, function readGroup(_, index) {
    return Number((value >> BigInt((7 - index) * 16)) & BigInt(0xff_ff));
  });
}

/** Writes all eight groups with four digits each. */
export function expandIpv6(value: bigint) {
  return getGroups(value)
    .map(function formatGroup(group) {
      return group.toString(16).padStart(4, "0");
    })
    .join(":");
}

/**
 * Writes the canonical form from RFC 5952: lowercase, no leading zeros, and the longest run
 * of two or more zero groups replaced by `::`. IPv4-mapped addresses keep a dotted tail.
 */
export function compressIpv6(value: bigint) {
  if (value >> BigInt(32) === BigInt(0xff_ff))
    return `::ffff:${formatIpv4(Number(value & BigInt(0xff_ff_ff_ff)))}`;
  const groups = getGroups(value);
  let bestStart = -1;
  let bestLength = 0;
  for (let start = 0; start < 8; start += 1) {
    let length = 0;
    while (start + length < 8 && groups[start + length] === 0) length += 1;
    if (length > bestLength && length >= 2) {
      bestStart = start;
      bestLength = length;
    }
  }
  const hexGroups = groups.map(function formatGroup(group) {
    return group.toString(16);
  });
  if (bestStart < 0) return hexGroups.join(":");
  const head = hexGroups.slice(0, bestStart).join(":");
  const tail = hexGroups.slice(bestStart + bestLength).join(":");
  return `${head}::${tail}`;
}

export interface Ipv6Network {
  address: bigint;
  prefix: number;
}

/** Reads `2001:db8::1/48`; a bare address is a /128. */
export function parseIpv6Network(text: string): Ipv6Network | undefined {
  const [addressText = "", prefixText, ...rest] = text.trim().split("/");
  if (rest.length > 0) return undefined;
  const address = parseIpv6(addressText);
  if (address === undefined) return undefined;
  if (prefixText === undefined) return { address, prefix: 128 };
  if (!/^\d{1,3}$/.test(prefixText.trim())) return undefined;
  const prefix = Number(prefixText);
  return prefix <= 128 ? { address, prefix } : undefined;
}

function prefixMask(prefix: number) {
  return allBits ^ ((BigInt(1) << BigInt(128 - prefix)) - BigInt(1));
}

/** The first and last address of a prefix and how many addresses it holds. */
export function describeIpv6Network({ address, prefix }: Ipv6Network) {
  const mask = prefixMask(prefix);
  const first = address & mask;
  const count = BigInt(1) << BigInt(128 - prefix);
  return { first, last: first + count - BigInt(1), count, mask };
}

const ipv6Types = [
  "unspecified",
  "loopback",
  "ipv4-mapped",
  "ipv4-translated",
  "discard",
  "teredo",
  "documentation",
  "6to4",
  "unique-local",
  "link-local",
  "site-local",
  "multicast",
  "global-unicast",
  "reserved",
] as const;

export type Ipv6Type = (typeof ipv6Types)[number];

const typeBlocks: readonly (readonly [string, number, Ipv6Type])[] = [
  ["::", 128, "unspecified"],
  ["::1", 128, "loopback"],
  ["::ffff:0:0", 96, "ipv4-mapped"],
  ["64:ff9b::", 96, "ipv4-translated"],
  ["64:ff9b:1::", 48, "ipv4-translated"],
  ["100::", 64, "discard"],
  ["2001::", 32, "teredo"],
  ["2001:db8::", 32, "documentation"],
  ["3fff::", 20, "documentation"],
  ["2002::", 16, "6to4"],
  ["fc00::", 7, "unique-local"],
  ["fe80::", 10, "link-local"],
  ["fec0::", 10, "site-local"],
  ["ff00::", 8, "multicast"],
  ["2000::", 3, "global-unicast"],
];

/** Names the special-purpose block an IPv6 address belongs to. */
export function getIpv6Type(address: bigint): Ipv6Type {
  for (const [blockText, prefix, type] of typeBlocks) {
    const mask = prefixMask(prefix);
    if ((address & mask) === ((parseIpv6(blockText) ?? BigInt(0)) & mask)) return type;
  }
  return "reserved";
}

/** The IPv4 address inside an IPv4-mapped or NAT64 address, if any. */
export function getEmbeddedIpv4(address: bigint) {
  const type = getIpv6Type(address);
  if (type !== "ipv4-mapped" && type !== "ipv4-translated") return undefined;
  return formatIpv4(Number(address & BigInt(0xff_ff_ff_ff)));
}

/** The `ip6.arpa` name used for reverse DNS lookups. */
export function toIpv6ReverseDns(address: bigint) {
  return `${expandIpv6(address).replaceAll(":", "").split("").toReversed().join(".")}.ip6.arpa`;
}

/** Reads an IPv4 address in any common form, including IPv4-mapped IPv6. */
export function parseIpv4OrMapped(text: string) {
  const direct = parseIpv4AnyFormat(text);
  if (direct !== undefined) return direct;
  const ipv6 = parseIpv6(text);
  if (ipv6 === undefined || ipv6 >> BigInt(32) !== BigInt(0xff_ff)) return undefined;
  return Number(ipv6 & BigInt(0xff_ff_ff_ff));
}
