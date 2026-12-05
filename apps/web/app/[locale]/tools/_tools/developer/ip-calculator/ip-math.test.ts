import { describe, expect, it } from "vitest";

import {
  describeIpv4Network,
  formatIpv4,
  formatIpv4Network,
  getIpv4Class,
  getIpv4Formats,
  getIpv4Scope,
  ipv4RangeToCidrs,
  parseIpv4,
  parseIpv4Network,
  prefixForHostCount,
  prefixForSubnetCount,
  splitIpv4Network,
} from "./ipv4";
import {
  compressIpv6,
  describeIpv6Network,
  expandIpv6,
  getEmbeddedIpv4,
  getIpv6Type,
  parseIpv4OrMapped,
  parseIpv6,
  parseIpv6Network,
} from "./ipv6";

function ipv6(text: string) {
  const value = parseIpv6(text);
  if (value === undefined) throw new Error(`Invalid test address ${text}`);
  return value;
}

function ip(text: string) {
  const value = parseIpv4(text);
  if (value === undefined) throw new Error(`Invalid test address ${text}`);
  return value;
}

describe("IPv4 networks", function () {
  it("reads CIDR and netmask notation", function () {
    expect(parseIpv4Network("10.1.2.3/8")).toEqual({ address: ip("10.1.2.3"), prefix: 8 });
    expect(parseIpv4Network("10.1.2.3 255.255.240.0")?.prefix).toBe(20);
    expect(parseIpv4Network("10.1.2.3/255.0.255.0")).toBeUndefined();
    expect(parseIpv4Network("256.1.1.1/8")).toBeUndefined();
  });

  it("computes the boundaries of a /26", function () {
    const details = describeIpv4Network({ address: ip("192.168.1.77"), prefix: 26 });
    expect(formatIpv4(details.network)).toBe("192.168.1.64");
    expect(formatIpv4(details.broadcast)).toBe("192.168.1.127");
    expect(formatIpv4(details.firstHost)).toBe("192.168.1.65");
    expect(formatIpv4(details.lastHost)).toBe("192.168.1.126");
    expect(details.hostCount).toBe(62);
    expect(formatIpv4(details.mask)).toBe("255.255.255.192");
    expect(formatIpv4(details.wildcard)).toBe("0.0.0.63");
  });

  it("handles point-to-point links, single hosts, and the whole space", function () {
    expect(describeIpv4Network({ address: ip("10.0.0.0"), prefix: 31 }).hostCount).toBe(2);
    expect(describeIpv4Network({ address: ip("10.0.0.5"), prefix: 32 }).hostCount).toBe(1);
    const everything = describeIpv4Network({ address: ip("8.8.8.8"), prefix: 0 });
    expect(everything.totalAddresses).toBe(2 ** 32);
    expect(formatIpv4(everything.broadcast)).toBe("255.255.255.255");
  });

  it("classifies special-purpose addresses", function () {
    expect(getIpv4Scope(ip("172.20.1.1"))).toBe("private");
    expect(getIpv4Scope(ip("100.100.1.1"))).toBe("shared");
    expect(getIpv4Scope(ip("198.51.100.4"))).toBe("documentation");
    expect(getIpv4Scope(ip("8.8.8.8"))).toBe("public");
    expect(getIpv4Class(ip("191.255.0.1"))).toBe("B");
  });
});

describe("IPv4 splitting and ranges", function () {
  it("splits a network into subnets", function () {
    const split = splitIpv4Network({ address: ip("10.0.0.0"), prefix: 24 }, 26);
    expect(split?.total).toBe(4);
    expect(split?.subnets.map(formatIpv4Network)).toEqual([
      "10.0.0.0/26",
      "10.0.0.64/26",
      "10.0.0.128/26",
      "10.0.0.192/26",
    ]);
    expect(prefixForSubnetCount(24, 5)).toBe(27);
    expect(prefixForHostCount(100)).toBe(25);
  });

  it("covers a range with the fewest blocks", function () {
    expect(ipv4RangeToCidrs(ip("192.168.0.1"), ip("192.168.0.10")).map(formatIpv4Network)).toEqual([
      "192.168.0.1/32",
      "192.168.0.2/31",
      "192.168.0.4/30",
      "192.168.0.8/31",
      "192.168.0.10/32",
    ]);
    expect(ipv4RangeToCidrs(0, 2 ** 32 - 1).map(formatIpv4Network)).toEqual(["0.0.0.0/0"]);
  });
});

describe("IPv4 formats", function () {
  it("converts between notations", function () {
    const formats = getIpv4Formats(ip("192.168.1.1"));
    expect(formats.integer).toBe("3232235777");
    expect(formats.hex).toBe("0xC0A80101");
    expect(formats.binary).toBe("11000000.10101000.00000001.00000001");
    expect(formats.mappedIpv6Hex).toBe("::ffff:c0a8:101");
    expect(formats.reverseDns).toBe("1.1.168.192.in-addr.arpa");
  });

  it("reads every notation back", function () {
    for (const text of [
      "3232235777",
      "0xc0a80101",
      "11000000.10101000.00000001.00000001",
      "0300.0250.01.01",
      "::ffff:192.168.1.1",
      "0:0:0:0:0:ffff:c0a8:0101",
    ]) {
      expect(parseIpv4OrMapped(text)).toBe(ip("192.168.1.1"));
    }
    expect(parseIpv4OrMapped("4294967296")).toBeUndefined();
  });
});

describe("IPv6", function () {
  it("expands and compresses addresses", function () {
    const value = ipv6("2001:DB8:0:0:1:0:0:1");
    expect(compressIpv6(value)).toBe("2001:db8::1:0:0:1");
    expect(expandIpv6(value)).toBe("2001:0db8:0000:0000:0001:0000:0000:0001");
    expect(compressIpv6(ipv6("::"))).toBe("::");
    expect(compressIpv6(ipv6("[fe80::1%eth0]"))).toBe("fe80::1");
    expect(parseIpv6("1::2::3")).toBeUndefined();
    expect(parseIpv6("1:2:3:4:5:6:7:8:9")).toBeUndefined();
  });

  it("computes prefix ranges and counts beyond 64 bits", function () {
    expect(parseIpv6Network("2001:db8:abcd:12::1/48")).toEqual({
      address: ipv6("2001:db8:abcd:12::1"),
      prefix: 48,
    });
    const details = describeIpv6Network({ address: ipv6("2001:db8:abcd:12::1"), prefix: 48 });
    expect(compressIpv6(details.first)).toBe("2001:db8:abcd::");
    expect(compressIpv6(details.last)).toBe("2001:db8:abcd:ffff:ffff:ffff:ffff:ffff");
    expect(details.count).toBe(BigInt(2) ** BigInt(80));
  });

  it("classifies addresses and finds embedded IPv4", function () {
    expect(getIpv6Type(ipv6("fe80::1"))).toBe("link-local");
    expect(getIpv6Type(ipv6("fd12:3456::1"))).toBe("unique-local");
    expect(getIpv6Type(ipv6("ff02::1"))).toBe("multicast");
    expect(getIpv6Type(ipv6("2001:db8::1"))).toBe("documentation");
    expect(getIpv6Type(ipv6("2606:4700::1111"))).toBe("global-unicast");
    const mapped = ipv6("::ffff:10.0.0.1");
    expect(getEmbeddedIpv4(mapped)).toBe("10.0.0.1");
    expect(compressIpv6(mapped)).toBe("::ffff:10.0.0.1");
  });
});
