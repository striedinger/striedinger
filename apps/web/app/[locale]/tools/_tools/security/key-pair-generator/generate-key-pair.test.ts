import { describe, expect, it } from "vitest";

import { base64ToBytes } from "../shared/byte-encoding";
import { generateKeyPair } from "./generate-key-pair";

function decodePem(pem: string) {
  const der = base64ToBytes(pem.replaceAll(/-----[^-]+-----|\s/g, ""));
  if (!der) throw new Error("Invalid PEM");
  return der;
}

describe("generateKeyPair", function () {
  it("exports an Ed25519 pair whose PEM private key signs for its JWK public key", async function () {
    const pair = await generateKeyPair("ed25519", "me@laptop");
    expect(pair.openSshPublicKey).toMatch(
      /^ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAI[\w+/]+=* me@laptop$/,
    );
    expect(pair.openSshPrivateKey).toContain("-----BEGIN OPENSSH PRIVATE KEY-----");
    expect(pair.fingerprint).toMatch(/^SHA256:[\w+/]{43}$/);

    const der = decodePem(pair.pemPrivateKey);
    const privateKey = await crypto.subtle.importKey("pkcs8", der, { name: "Ed25519" }, false, [
      "sign",
    ]);
    const publicKey = await crypto.subtle.importKey(
      "jwk",
      JSON.parse(pair.publicJwk) as JsonWebKey,
      { name: "Ed25519" },
      false,
      ["verify"],
    );
    const message = new TextEncoder().encode("hello");
    const signature = await crypto.subtle.sign("Ed25519", privateKey, message);
    expect(await crypto.subtle.verify("Ed25519", publicKey, signature, message)).toBe(true);
  });

  it("names ECDSA keys after their curve", async function () {
    const pair = await generateKeyPair("ecdsa-p384", "");
    expect(pair.openSshPublicKey.startsWith("ecdsa-sha2-nistp384 ")).toBe(true);
    expect(pair.pemPublicKey).toContain("-----BEGIN PUBLIC KEY-----");
  });
});
