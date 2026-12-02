import { describe, expect, it } from "vitest";

import {
  findMatchingAlgorithms,
  formatDigest,
  hashAlgorithms,
  parseChecksum,
  parseChecksumList,
  verifyAgainstList,
} from "./hash-algorithms";
import { hashBlob, hashBytes, type HashDigests } from "./hash-stream";

const encoder = new TextEncoder();

function readDigest(
  digests: HashDigests,
  algorithm: keyof HashDigests,
  format: "hex" | "hex-upper" | "base64" = "hex",
) {
  const digest = digests[algorithm];
  if (!digest) throw new Error(`No ${algorithm} digest`);
  return formatDigest(digest, format);
}

function readChecksum(text: string) {
  const checksum = parseChecksum(text);
  if (!checksum) throw new Error("Unreadable checksum");
  return checksum;
}

describe("hashing", function () {
  it("matches published digests of “abc”", async function () {
    const digests = await hashBytes(encoder.encode("abc"), hashAlgorithms, null);
    function hex(algorithm: keyof HashDigests) {
      return readDigest(digests, algorithm);
    }
    expect(hex("md5")).toBe("900150983cd24fb0d6963f7d28e17f72");
    expect(hex("sha1")).toBe("a9993e364706816aba3e25717850c26c9cd0d89d");
    expect(hex("sha256")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(hex("sha3-256")).toBe(
      "3a985da74fe225b2045c172d6bd390bd855f086e3e9d525b46bfe24511431532",
    );
    expect(hex("blake3")).toBe("6437b3ac38465133ffb63b75273a8db548c558465d79db03fd359c6cd5bd9d85");
    expect(hex("crc32")).toBe("352441c2");
    expect(readDigest(digests, "md5", "base64")).toBe("kAFQmDzST7DWlj99KOF/cg==");
  });

  it("computes HMAC with the RFC 4231 test vector", async function () {
    const digests = await hashBytes(
      encoder.encode("what do ya want for nothing?"),
      ["sha256", "crc32"],
      encoder.encode("Jefe"),
    );
    expect(readDigest(digests, "sha256", "hex-upper")).toBe(
      "5BDCC146BF60754E6A042426089575C75A003F089D2739839DEC58B964EC3843",
    );
    expect(digests.crc32).toBeUndefined();
  });

  it("streams blobs in slices to the same digest", async function () {
    const bytes = new Uint8Array(9 * 1024 * 1024).fill(7);
    const progress: number[] = [];
    const streamed = await hashBlob(new Blob([bytes]), ["sha256"], null, function record(done) {
      progress.push(done);
    });
    const whole = await hashBytes(bytes, ["sha256"], null);
    expect(streamed.sha256).toEqual(whole.sha256);
    expect(progress).toEqual([8 * 1024 * 1024, bytes.length]);
  });
});

describe("checksum verification", function () {
  it("reads hex and Base64 checksums and finds the matching algorithm", async function () {
    const digests = await hashBytes(encoder.encode("abc"), ["md5", "sha256"], null);
    const expected = readChecksum(
      "BA:78:16:BF:8F:01:CF:EA:41:41:40:DE:5D:AE:22:23:B0:03:61:A3:96:17:7A:9C:B4:10:FF:61:F2:00:15:AD",
    );
    expect(findMatchingAlgorithms(expected, digests)).toEqual(["sha256"]);
    expect(findMatchingAlgorithms(readChecksum("kAFQmDzST7DWlj99KOF/cg=="), digests)).toEqual([
      "md5",
    ]);
    expect(parseChecksum("not a checksum!")).toBeNull();
  });

  it("parses GNU and BSD checksum lists and verifies files by name", async function () {
    const digests = await hashBytes(encoder.encode("abc"), ["sha256"], null);
    const entries = parseChecksumList(
      [
        "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad  abc.txt",
        "SHA256 (other.iso) = 0000000000000000000000000000000000000000000000000000000000000000",
        "# comment",
        "900150983cd24fb0d6963f7d28e17f72 *./legacy.bin",
      ].join("\n"),
    );
    expect(entries.map((entry) => entry.fileName)).toEqual(["abc.txt", "other.iso", "legacy.bin"]);
    expect(verifyAgainstList("abc.txt", digests, entries)).toBe("match");
    expect(verifyAgainstList("other.iso", digests, entries)).toBe("mismatch");
    expect(verifyAgainstList("legacy.bin", digests, entries)).toBe("not-computed");
    expect(verifyAgainstList("missing.zip", digests, entries)).toBe("not-listed");
  });
});
