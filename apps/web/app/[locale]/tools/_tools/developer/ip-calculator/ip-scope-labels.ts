import type { IpCalculatorMessageKey } from "./ip-calculator-messages";
import type { Ipv4Scope } from "./ipv4";
import type { Ipv6Type } from "./ipv6";

export const ipv4ScopeLabelKeys = {
  "this-network": "This network",
  private: "Private",
  shared: "Shared address space (CGNAT)",
  loopback: "Loopback",
  "link-local": "Link-local",
  documentation: "Documentation",
  benchmarking: "Benchmarking",
  multicast: "Multicast",
  reserved: "Reserved",
  broadcast: "Broadcast",
  public: "Public",
} as const satisfies Record<Ipv4Scope, IpCalculatorMessageKey>;

export const ipv6TypeLabelKeys = {
  unspecified: "Unspecified",
  loopback: "Loopback",
  "ipv4-mapped": "IPv4-mapped",
  "ipv4-translated": "IPv4/IPv6 translation (NAT64)",
  discard: "Discard",
  teredo: "Teredo",
  documentation: "Documentation",
  "6to4": "6to4",
  "unique-local": "Unique local (ULA)",
  "link-local": "Link-local",
  "site-local": "Site-local (deprecated)",
  multicast: "Multicast",
  "global-unicast": "Global unicast",
  reserved: "Reserved",
} as const satisfies Record<Ipv6Type, IpCalculatorMessageKey>;
