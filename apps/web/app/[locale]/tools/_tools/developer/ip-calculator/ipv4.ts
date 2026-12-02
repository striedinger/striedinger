const addressCount = 2 ** 32;

/** Reads a dotted-decimal IPv4 address as an unsigned 32-bit integer. */
export function parseIpv4(text: string) {
  const parts = text.trim().split(".");
  if (parts.length !== 4) return undefined;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return undefined;
    const octet = Number(part);
    if (octet > 255) return undefined;
    value = value * 256 + octet;
  }
  return value;
}

export function formatIpv4(value: number) {
  return [24, 16, 8, 0]
    .map(function readOctet(shift) {
      return Math.floor(value / 2 ** shift) % 256;
    })
    .join(".");
}

function getOctets(value: number) {
  return [24, 16, 8, 0].map(function readOctet(shift) {
    return Math.floor(value / 2 ** shift) % 256;
  });
}

function prefixToMask(prefix: number) {
  return prefix === 0 ? 0 : addressCount - 2 ** (32 - prefix);
}

/** Returns the prefix length of a contiguous netmask such as 255.255.240.0. */
function maskToPrefix(mask: number) {
  for (let prefix = 0; prefix <= 32; prefix += 1) {
    if (prefixToMask(prefix) === mask) return prefix;
  }
  return undefined;
}

export interface Ipv4Network {
  address: number;
  prefix: number;
}

/**
 * Reads a network as `192.168.1.10/24`, `192.168.1.10/255.255.255.0`, or an address and a
 * mask separated by a space. A bare address is a /32.
 */
export function parseIpv4Network(text: string): Ipv4Network | undefined {
  const [addressText = "", prefixText, ...rest] = text.trim().split(/\s*\/\s*|\s+/);
  if (rest.length > 0) return undefined;
  const address = parseIpv4(addressText);
  if (address === undefined) return undefined;
  if (prefixText === undefined) return { address, prefix: 32 };
  if (/^\d{1,2}$/.test(prefixText)) {
    const prefix = Number(prefixText);
    return prefix <= 32 ? { address, prefix } : undefined;
  }
  const mask = parseIpv4(prefixText);
  const prefix = mask === undefined ? undefined : maskToPrefix(mask);
  return prefix === undefined ? undefined : { address, prefix };
}

const ipv4Scopes = [
  "this-network",
  "private",
  "shared",
  "loopback",
  "link-local",
  "documentation",
  "benchmarking",
  "multicast",
  "reserved",
  "broadcast",
  "public",
] as const;

export type Ipv4Scope = (typeof ipv4Scopes)[number];

const scopeBlocks: readonly (readonly [string, number, Ipv4Scope])[] = [
  ["255.255.255.255", 32, "broadcast"],
  ["0.0.0.0", 8, "this-network"],
  ["10.0.0.0", 8, "private"],
  ["100.64.0.0", 10, "shared"],
  ["127.0.0.0", 8, "loopback"],
  ["169.254.0.0", 16, "link-local"],
  ["172.16.0.0", 12, "private"],
  ["192.0.0.0", 24, "reserved"],
  ["192.0.2.0", 24, "documentation"],
  ["192.168.0.0", 16, "private"],
  ["198.18.0.0", 15, "benchmarking"],
  ["198.51.100.0", 24, "documentation"],
  ["203.0.113.0", 24, "documentation"],
  ["224.0.0.0", 4, "multicast"],
  ["240.0.0.0", 4, "reserved"],
];

function isInBlock(address: number, blockAddress: number, prefix: number) {
  const size = 2 ** (32 - prefix);
  return Math.floor(address / size) === Math.floor(blockAddress / size);
}

/** Names the IANA special-purpose block an address belongs to, or `public`. */
export function getIpv4Scope(address: number): Ipv4Scope {
  for (const [blockText, prefix, scope] of scopeBlocks) {
    if (isInBlock(address, parseIpv4(blockText) ?? 0, prefix)) return scope;
  }
  return "public";
}

/** The historical classful network an address falls in. */
export function getIpv4Class(address: number) {
  const firstOctet = Math.floor(address / 2 ** 24);
  if (firstOctet < 128) return "A";
  if (firstOctet < 192) return "B";
  if (firstOctet < 224) return "C";
  if (firstOctet < 240) return "D";
  return "E";
}

export function toDottedBinary(value: number) {
  return getOctets(value)
    .map(function formatOctet(octet) {
      return octet.toString(2).padStart(8, "0");
    })
    .join(".");
}

export interface Ipv4NetworkDetails {
  address: number;
  broadcast: number;
  firstHost: number;
  hostCount: number;
  lastHost: number;
  mask: number;
  network: number;
  prefix: number;
  totalAddresses: number;
  wildcard: number;
}

/** Works out a network's boundaries. /31 links and /32 hosts have no network or broadcast. */
export function describeIpv4Network({ address, prefix }: Ipv4Network): Ipv4NetworkDetails {
  const totalAddresses = 2 ** (32 - prefix);
  const network = Math.floor(address / totalAddresses) * totalAddresses;
  const broadcast = network + totalAddresses - 1;
  const hasReservedEnds = prefix < 31;
  const mask = prefixToMask(prefix);
  return {
    address,
    broadcast,
    firstHost: hasReservedEnds ? network + 1 : network,
    hostCount: hasReservedEnds ? totalAddresses - 2 : totalAddresses,
    lastHost: hasReservedEnds ? broadcast - 1 : broadcast,
    mask,
    network,
    prefix,
    totalAddresses,
    wildcard: addressCount - 1 - mask,
  };
}

export const maximumListedSubnets = 1_024;

/**
 * Divides a network into equal subnets with a longer prefix. Lists at most
 * {@link maximumListedSubnets}; `total` counts them all.
 */
export function splitIpv4Network(network: Ipv4Network, newPrefix: number) {
  if (newPrefix < network.prefix || newPrefix > 32) return undefined;
  const { network: start } = describeIpv4Network(network);
  const total = 2 ** (newPrefix - network.prefix);
  const size = 2 ** (32 - newPrefix);
  const subnets: Ipv4Network[] = [];
  for (let index = 0; index < Math.min(total, maximumListedSubnets); index += 1) {
    subnets.push({ address: start + index * size, prefix: newPrefix });
  }
  return { subnets, total };
}

/** The prefix that divides a network into at least `count` subnets. */
export function prefixForSubnetCount(prefix: number, count: number) {
  return prefix + Math.ceil(Math.log2(Math.max(1, count)));
}

/** The prefix whose subnets each hold at least `hosts` usable addresses. */
export function prefixForHostCount(hosts: number) {
  for (let prefix = 32; prefix >= 0; prefix -= 1) {
    if (describeIpv4Network({ address: 0, prefix }).hostCount >= hosts) return prefix;
  }
  return 0;
}

/** Covers an inclusive address range with the fewest CIDR blocks. */
export function ipv4RangeToCidrs(start: number, end: number) {
  const blocks: Ipv4Network[] = [];
  let current = start;
  while (current <= end) {
    let prefix = 32;
    while (prefix > 0) {
      const size = 2 ** (33 - prefix);
      if (current % size !== 0 || current + size - 1 > end) break;
      prefix -= 1;
    }
    blocks.push({ address: current, prefix });
    current += 2 ** (32 - prefix);
  }
  return blocks;
}

export function formatIpv4Network({ address, prefix }: Ipv4Network) {
  return `${formatIpv4(address)}/${prefix}`;
}

/**
 * Reads an IPv4 address written in any common form: dotted decimal, dotted binary or octal,
 * a 32-bit integer, `0x` hexadecimal, `0b` binary, or `0o` octal.
 */
export function parseIpv4AnyFormat(text: string) {
  const trimmed = text.trim().toLowerCase();
  const dotted = parseIpv4(trimmed);
  if (dotted !== undefined) return dotted;
  const octets = trimmed.split(".");
  if (octets.length === 4) {
    const radix = octets.every(function isBinaryOctet(octet) {
      return /^[01]{8}$/.test(octet);
    })
      ? 2
      : octets.every(function isOctalOctet(octet) {
            return /^0[0-7]{1,3}$/.test(octet);
          })
        ? 8
        : octets.every(function isHexOctet(octet) {
              return /^0x[\da-f]{1,2}$/.test(octet);
            })
          ? 16
          : undefined;
    if (radix === undefined) return undefined;
    const values = octets.map(function readOctet(octet) {
      return Number.parseInt(radix === 16 ? octet.slice(2) : octet, radix);
    });
    if (
      values.some(function isTooLarge(octet) {
        return octet > 255;
      })
    ) {
      return undefined;
    }
    return values.reduce(function appendOctet(total, octet) {
      return total * 256 + octet;
    }, 0);
  }
  const compact = trimmed.replaceAll(/[\s_]/g, "");
  const patterns: readonly (readonly [RegExp, number])[] = [
    [/^0x([\da-f]{1,8})$/, 16],
    [/^0b([01]{1,32})$/, 2],
    [/^0o([0-7]{1,11})$/, 8],
    [/^(\d{1,10})$/, 10],
  ];
  for (const [pattern, radix] of patterns) {
    const digits = pattern.exec(compact)?.[1];
    if (digits === undefined) continue;
    const value = Number.parseInt(digits, radix);
    return value < addressCount ? value : undefined;
  }
  return undefined;
}

/** Every common way to write an IPv4 address. */
export function getIpv4Formats(value: number) {
  const octets = getOctets(value);
  const hex = value.toString(16).padStart(8, "0");
  return {
    dotted: formatIpv4(value),
    integer: String(value),
    hex: `0x${hex.toUpperCase()}`,
    dottedHex: octets
      .map(function formatOctet(octet) {
        return `0x${octet.toString(16).padStart(2, "0").toUpperCase()}`;
      })
      .join("."),
    binary: toDottedBinary(value),
    octal: `0o${value.toString(8)}`,
    dottedOctal: octets
      .map(function formatOctet(octet) {
        return `0${octet.toString(8)}`;
      })
      .join("."),
    mappedIpv6: `::ffff:${formatIpv4(value)}`,
    mappedIpv6Hex: `::ffff:${Number.parseInt(hex.slice(0, 4), 16).toString(16)}:${Number.parseInt(hex.slice(4), 16).toString(16)}`,
    reverseDns: `${octets.toReversed().join(".")}.in-addr.arpa`,
  };
}
