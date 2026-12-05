import { describe, expect, it } from "vitest";

import { base64ToBytes } from "../shared/byte-encoding";
import {
  encodeSshPublicKeyBlob,
  formatOpenSshPrivateKey,
  formatSshPublicKey,
  getSshFingerprint,
  sshKeyMaterialFromJwk,
  sshMpint,
  type SshKeyMaterial,
} from "./openssh";

function hexToBytes(hex: string) {
  return Uint8Array.from(hex.match(/../g) ?? [], function parseByte(pair) {
    return Number.parseInt(pair, 16);
  });
}

const rfc8032Seed = hexToBytes("9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60");

const rfc8032Key: SshKeyMaterial = {
  type: "ed25519",
  seed: rfc8032Seed,
  publicKey: hexToBytes("d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a"),
};

function decodeBase64(text: string) {
  const bytes = base64ToBytes(text);
  if (!bytes) throw new Error("Invalid Base64");
  return bytes;
}

function fieldAt(fields: readonly Uint8Array[], index: number) {
  const field = fields[index];
  if (!field) throw new Error(`Missing field ${String(index)}`);
  return field;
}

function getPublicBytes(material: SshKeyMaterial) {
  if (material.type === "ed25519") return material.publicKey;
  if (material.type === "ecdsa") return material.publicPoint;
  return material.n;
}

function readSshFields(bytes: Uint8Array, count: number) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const fields: Uint8Array[] = [];
  let offset = 0;
  for (let index = 0; index < count; index += 1) {
    const length = view.getUint32(offset);
    fields.push(bytes.subarray(offset + 4, offset + 4 + length));
    offset += 4 + length;
  }
  return { fields, offset };
}

const decoder = new TextDecoder();

describe("OpenSSH public keys", function () {
  it("encodes Ed25519 keys as ssh-ed25519 lines", function () {
    const line = formatSshPublicKey(rfc8032Key, "me@laptop");
    expect(line).toMatch(/^ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAI[\w+/]+=* me@laptop$/);
    const blob = encodeSshPublicKeyBlob(rfc8032Key);
    expect(blob).toHaveLength(4 + 11 + 4 + 32);
  });

  it("pads integers whose high bit is set", function () {
    expect([...sshMpint(new Uint8Array([0, 0, 0x80, 1]))]).toEqual([0, 0, 0, 3, 0, 0x80, 1]);
    expect([...sshMpint(new Uint8Array([0x01, 0x00, 0x01]))]).toEqual([0, 0, 0, 3, 1, 0, 1]);
  });

  it("fingerprints the blob like ssh-keygen", async function () {
    const digest = new Uint8Array(
      await crypto.subtle.digest("SHA-256", new Uint8Array(encodeSshPublicKeyBlob(rfc8032Key))),
    );
    const fingerprint = await getSshFingerprint(rfc8032Key);
    expect(fingerprint).toMatch(/^SHA256:[\w+/]{43}$/);
    expect(base64ToBytes(fingerprint.slice(7))).toEqual(digest);
  });
});

describe("OpenSSH private keys", function () {
  it("writes the openssh-key-v1 structure with matching check integers and padding", function () {
    const pem = formatOpenSshPrivateKey(rfc8032Key, "me@laptop", 0xdeadbeef);
    const lines = pem.trim().split("\n");
    expect(lines[0]).toBe("-----BEGIN OPENSSH PRIVATE KEY-----");
    expect(lines.at(-1)).toBe("-----END OPENSSH PRIVATE KEY-----");
    expect(
      lines.slice(1, -1).every(function fitsWidth(line) {
        return line.length <= 70;
      }),
    ).toBe(true);

    const body = decodeBase64(lines.slice(1, -1).join(""));
    const magic = "openssh-key-v1\0";
    expect(decoder.decode(body.subarray(0, magic.length))).toBe(magic);
    const rest = body.subarray(magic.length);
    const view = new DataView(rest.buffer, rest.byteOffset);
    const header = readSshFields(rest, 3);
    expect(
      header.fields.map(function decodeField(field) {
        return decoder.decode(field);
      }),
    ).toEqual(["none", "none", ""]);
    expect(view.getUint32(header.offset)).toBe(1);
    const keys = readSshFields(rest.subarray(header.offset + 4), 2);
    expect(keys.fields[0]).toEqual(encodeSshPublicKeyBlob(rfc8032Key));

    const privateSection = fieldAt(keys.fields, 1);
    expect(privateSection.length % 8).toBe(0);
    const privateView = new DataView(privateSection.buffer, privateSection.byteOffset);
    expect(privateView.getUint32(0)).toBe(0xdeadbeef);
    expect(privateView.getUint32(4)).toBe(0xdeadbeef);
    const privateFields = readSshFields(privateSection.subarray(8), 4);
    expect(decoder.decode(privateFields.fields[0])).toBe("ssh-ed25519");
    expect(privateFields.fields[1]).toEqual(rfc8032Key.publicKey);
    expect(fieldAt(privateFields.fields, 2).subarray(0, 32)).toEqual(rfc8032Seed);
    expect(decoder.decode(privateFields.fields[3])).toBe("me@laptop");
    const padding = privateSection.subarray(8 + privateFields.offset);
    expect(Array.from(padding)).toEqual(
      Array.from({ length: padding.length }, function expectedByte(_, index) {
        return index + 1;
      }),
    );
  });

  it("builds key material from WebCrypto keys", async function () {
    const ed25519 = (await crypto.subtle.generateKey({ name: "Ed25519" }, true, [
      "sign",
      "verify",
    ])) as CryptoKeyPair;
    const material = sshKeyMaterialFromJwk(
      await crypto.subtle.exportKey("jwk", ed25519.privateKey),
    );
    const raw = new Uint8Array(await crypto.subtle.exportKey("raw", ed25519.publicKey));
    expect(getPublicBytes(material)).toEqual(raw);

    const ecdsa = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-384" }, true, [
      "sign",
      "verify",
    ]);
    const ecdsaMaterial = sshKeyMaterialFromJwk(
      await crypto.subtle.exportKey("jwk", ecdsa.privateKey),
    );
    expect(formatSshPublicKey(ecdsaMaterial, "")).toMatch(
      /^ecdsa-sha2-nistp384 AAAAE2VjZHNhLXNoYTItbmlzdHAzODQ/,
    );
    expect(getPublicBytes(ecdsaMaterial)).toHaveLength(97);
  });
});
