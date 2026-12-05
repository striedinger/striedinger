import { describe, expect, it } from "vitest";

import {
  decryptBlob,
  decryptText,
  EncryptionError,
  encryptBlob,
  encryptText,
  isEncryptedText,
} from "./encryption-format";

const fastIterations = 10_000;

async function getFailureReason(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    if (error instanceof EncryptionError) return error.reason;
    throw error;
  }
  return "succeeded";
}

function flipByte(bytes: Uint8Array, index: number) {
  const copy = bytes.slice();
  copy[index] = (copy[index] ?? 0) ^ 1;
  return copy;
}

function createBytes(length: number) {
  return Uint8Array.from({ length }, function byteAt(_, index) {
    return (index * 31 + 7) % 256;
  });
}

describe("text encryption", function () {
  it("round-trips Unicode text and recognizes its own output", async function () {
    const sealed = await encryptText("Grüße, 世界 🔐", "correct horse", fastIterations);
    expect(isEncryptedText(sealed)).toBe(true);
    expect(isEncryptedText("hello world")).toBe(false);
    expect(await decryptText(sealed, "correct horse")).toBe("Grüße, 世界 🔐");
  });

  it("reports a wrong password", async function () {
    const sealed = await encryptText("secret", "right", fastIterations);
    expect(await getFailureReason(decryptText(sealed, "wrong"))).toBe("password");
  });

  it("encrypts the same text differently each time", async function () {
    const first = await encryptText("same", "pw", fastIterations);
    const second = await encryptText("same", "pw", fastIterations);
    expect(first).not.toBe(second);
  });
});

describe("chunked file encryption", function () {
  const options = { iterations: fastIterations, chunkSize: 1_024 };

  it("round-trips data spanning several chunks, and empty data", async function () {
    const data = createBytes(5_000);
    const sealed = await encryptBlob(new Blob([data]), "pw", options);
    const opened = await decryptBlob(sealed, "pw");
    expect(new Uint8Array(await opened.arrayBuffer())).toEqual(data);

    const empty = await decryptBlob(await encryptBlob(new Blob([]), "pw", options), "pw");
    expect(empty.size).toBe(0);
  });

  it("detects truncation at a chunk boundary and tampering", async function () {
    const sealed = new Uint8Array(
      await (await encryptBlob(new Blob([createBytes(3_000)]), "pw", options)).arrayBuffer(),
    );
    const headerLength = sealed.length - (3_000 + 3 * 16);
    const truncated = sealed.slice(0, headerLength + 2 * (1_024 + 16));
    expect(await getFailureReason(decryptBlob(new Blob([truncated]), "pw"))).toBe("corrupted");

    const tampered = flipByte(sealed, sealed.length - 20);
    expect(await getFailureReason(decryptBlob(new Blob([tampered]), "pw"))).toBe("corrupted");
  });

  it("rejects data in another format", async function () {
    expect(await getFailureReason(decryptBlob(new Blob(["not encrypted at all"]), "pw"))).toBe(
      "format",
    );
  });
});
