import { describe, expect, it } from "vitest";

import {
  createNanoId,
  createUlidGenerator,
  createUuidV4,
  createUuidV7Generator,
  cryptoRandomBytes,
  formatUuidText,
  inspectId,
} from "./generate-ids";

function sequenceBytes(values: readonly number[]) {
  let position = 0;
  return function nextBytes(length: number) {
    return Uint8Array.from({ length }, function nextByte() {
      const value = values[position % values.length] ?? 0;
      position += 1;
      return value;
    });
  };
}

describe("ID generation", function () {
  it("sets the version and variant bits of UUID v4", function () {
    const uuid = createUuidV4(cryptoRandomBytes);
    expect(uuid).toMatch(/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/);
    expect(createUuidV4(sequenceBytes([0xff]))).toBe("ffffffff-ffff-4fff-bfff-ffffffffffff");
  });

  it("lays out UUID v7 with a 48-bit timestamp, then version, counter, and variant", function () {
    const createUuidV7 = createUuidV7Generator(sequenceBytes([0]));
    const timestamp = 0x01_8f_3c_2a_1b_0c;
    const uuid = createUuidV7(timestamp);
    expect(uuid).toBe("018f3c2a-1b0c-7000-8000-000000000000");
    expect(inspectId(uuid)).toMatchObject({ version: 7, variant: "rfc", timestamp });
  });

  it("keeps UUID v7 and ULID values in generation order within one millisecond", function () {
    const createUuidV7 = createUuidV7Generator(cryptoRandomBytes);
    const createUlid = createUlidGenerator(cryptoRandomBytes);
    const uuids = Array.from({ length: 500 }, () => createUuidV7(1_700_000_000_000));
    const ulids = Array.from({ length: 500 }, () => createUlid(1_700_000_000_000));
    expect(uuids.toSorted()).toEqual(uuids);
    expect(new Set(uuids).size).toBe(500);
    expect(ulids.toSorted()).toEqual(ulids);
    expect(new Set(ulids).size).toBe(500);
  });

  it("encodes the ULID timestamp in Crockford Base32", function () {
    const createUlid = createUlidGenerator(sequenceBytes([0]));
    const ulid = createUlid(1_469_918_176_385);
    expect(ulid).toBe("01ARYZ6S410000000000000000");
    expect(createUlid(1_469_918_176_385)).toBe("01ARYZ6S410000000000000001");
    expect(inspectId(ulid.toLowerCase())).toEqual({
      kind: "ulid",
      canonical: ulid,
      timestamp: 1_469_918_176_385,
    });
  });

  it("draws Nano ID characters without modulo bias", function () {
    const alphabet = ["a", "b", "c"];
    expect(createNanoId(sequenceBytes([3, 7, 0, 1, 2, 5]), alphabet, 3)).toBe("abc");
    const id = createNanoId(cryptoRandomBytes, Array.from("0123456789"), 64);
    expect(id).toMatch(/^\d{64}$/);
  });

  it("formats UUIDs and reads them back in any spelling", function () {
    const uuid = "6ba7b810-9dad-11d1-80b4-00c04fd430c8";
    expect(formatUuidText(uuid, { braces: true, hyphens: false, uppercase: true })).toBe(
      "{6BA7B8109DAD11D180B400C04FD430C8}",
    );
    expect(inspectId(`urn:uuid:${uuid}`)).toMatchObject({
      canonical: uuid,
      version: 1,
      variant: "rfc",
      timestamp: Date.UTC(1998, 1, 4, 22, 13, 53, 151),
    });
    expect(inspectId("00000000-0000-0000-0000-000000000000")).toMatchObject({ special: "nil" });
    expect(inspectId("not an id")).toBeNull();
  });
});
