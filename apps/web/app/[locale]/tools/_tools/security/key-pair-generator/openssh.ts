import { base64ToBytes, bytesToBase64 } from "../shared/byte-encoding";

type EcdsaCurve = "nistp256" | "nistp384" | "nistp521";

export type SshKeyMaterial =
  | { publicKey: Uint8Array; seed: Uint8Array; type: "ed25519" }
  | {
      d: Uint8Array;
      e: Uint8Array;
      n: Uint8Array;
      p: Uint8Array;
      q: Uint8Array;
      qi: Uint8Array;
      type: "rsa";
    }
  | { curve: EcdsaCurve; d: Uint8Array; publicPoint: Uint8Array; type: "ecdsa" };

const textEncoder = new TextEncoder();

/** Joins byte arrays into one. */
function concatBytes(...parts: readonly Uint8Array[]) {
  const result = new Uint8Array(
    parts.reduce(function addLength(total, part) {
      return total + part.length;
    }, 0),
  );
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}

function uint32(value: number) {
  const bytes = new Uint8Array(4);
  new DataView(bytes.buffer).setUint32(0, value);
  return bytes;
}

/** An SSH wire-format `string`: a 32-bit length, then the bytes. */
function sshString(value: Uint8Array | string) {
  const bytes = typeof value === "string" ? textEncoder.encode(value) : value;
  return concatBytes(uint32(bytes.length), bytes);
}

/** An SSH `mpint`: a positive big-endian integer without leading zeros, with a zero byte when the high bit is set. */
export function sshMpint(bytes: Uint8Array) {
  let start = 0;
  while (start < bytes.length && bytes[start] === 0) start += 1;
  const trimmed = bytes.subarray(start);
  const needsPadding = trimmed.length > 0 && ((trimmed[0] ?? 0) & 0x80) !== 0;
  return sshString(needsPadding ? concatBytes(new Uint8Array([0]), trimmed) : trimmed);
}

/** The OpenSSH key type name, such as `ssh-ed25519`. */
function getSshKeyType(material: SshKeyMaterial) {
  switch (material.type) {
    case "ed25519":
      return "ssh-ed25519";
    case "rsa":
      return "ssh-rsa";
    case "ecdsa":
      return `ecdsa-sha2-${material.curve}`;
  }
}

/** The public key blob that `authorized_keys` lines and fingerprints are built from. */
export function encodeSshPublicKeyBlob(material: SshKeyMaterial) {
  const type = sshString(getSshKeyType(material));
  switch (material.type) {
    case "ed25519":
      return concatBytes(type, sshString(material.publicKey));
    case "rsa":
      return concatBytes(type, sshMpint(material.e), sshMpint(material.n));
    case "ecdsa":
      return concatBytes(type, sshString(material.curve), sshString(material.publicPoint));
  }
}

/** A public key line for `authorized_keys`, such as `ssh-ed25519 AAAA… comment`. */
export function formatSshPublicKey(material: SshKeyMaterial, comment: string) {
  const line = `${getSshKeyType(material)} ${bytesToBase64(encodeSshPublicKeyBlob(material))}`;
  return comment.trim() ? `${line} ${comment.trim()}` : line;
}

function encodePrivateFields(material: SshKeyMaterial) {
  switch (material.type) {
    case "ed25519":
      return concatBytes(
        sshString(material.publicKey),
        sshString(concatBytes(material.seed, material.publicKey)),
      );
    case "rsa":
      return concatBytes(
        sshMpint(material.n),
        sshMpint(material.e),
        sshMpint(material.d),
        sshMpint(material.qi),
        sshMpint(material.p),
        sshMpint(material.q),
      );
    case "ecdsa":
      return concatBytes(
        sshString(material.curve),
        sshString(material.publicPoint),
        sshMpint(material.d),
      );
  }
}

function wrapBase64(base64: string, width: number) {
  return base64.match(new RegExp(`.{1,${width}}`, "g"))?.join("\n") ?? "";
}

/**
 * An unencrypted private key in OpenSSH's `openssh-key-v1` format, as `ssh-keygen` writes it.
 * The check integers let OpenSSH confirm a passphrase; they are random but equal.
 */
export function formatOpenSshPrivateKey(
  material: SshKeyMaterial,
  comment: string,
  checkInteger: number,
) {
  const check = uint32(checkInteger >>> 0);
  const unpadded = concatBytes(
    check,
    check,
    sshString(getSshKeyType(material)),
    encodePrivateFields(material),
    sshString(comment.trim()),
  );
  const paddingLength = (8 - (unpadded.length % 8)) % 8;
  const padding = Uint8Array.from({ length: paddingLength }, function paddingByte(_, index) {
    return index + 1;
  });
  const body = concatBytes(
    textEncoder.encode("openssh-key-v1\0"),
    sshString("none"),
    sshString("none"),
    sshString(""),
    uint32(1),
    sshString(encodeSshPublicKeyBlob(material)),
    sshString(concatBytes(unpadded, padding)),
  );
  return `-----BEGIN OPENSSH PRIVATE KEY-----\n${wrapBase64(bytesToBase64(body), 70)}\n-----END OPENSSH PRIVATE KEY-----\n`;
}

/** The fingerprint `ssh-keygen -l` prints: `SHA256:` and the unpadded Base64 digest of the blob. */
export async function getSshFingerprint(material: SshKeyMaterial) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new Uint8Array(encodeSshPublicKeyBlob(material)),
  );
  return `SHA256:${bytesToBase64(new Uint8Array(digest)).replace(/=+$/, "")}`;
}

function decodeJwkField(value: string | undefined) {
  const bytes = value === undefined ? undefined : base64ToBytes(value);
  if (!bytes) throw new Error("The key is missing a field.");
  return bytes;
}

const curveNames: Readonly<Record<string, EcdsaCurve>> = {
  "P-256": "nistp256",
  "P-384": "nistp384",
  "P-521": "nistp521",
};

/** Reads the key material OpenSSH needs from an exported private JWK. */
export function sshKeyMaterialFromJwk(jwk: JsonWebKey): SshKeyMaterial {
  if (jwk.kty === "OKP" && jwk.crv === "Ed25519") {
    return { type: "ed25519", publicKey: decodeJwkField(jwk.x), seed: decodeJwkField(jwk.d) };
  }
  if (jwk.kty === "RSA") {
    return {
      type: "rsa",
      n: decodeJwkField(jwk.n),
      e: decodeJwkField(jwk.e),
      d: decodeJwkField(jwk.d),
      p: decodeJwkField(jwk.p),
      q: decodeJwkField(jwk.q),
      qi: decodeJwkField(jwk.qi),
    };
  }
  const curve = curveNames[jwk.crv ?? ""];
  if (jwk.kty === "EC" && curve) {
    return {
      type: "ecdsa",
      curve,
      publicPoint: concatBytes(new Uint8Array([4]), decodeJwkField(jwk.x), decodeJwkField(jwk.y)),
      d: decodeJwkField(jwk.d),
    };
  }
  throw new Error("This key type has no OpenSSH format.");
}

/** Wraps DER bytes in PEM armor with the given label, such as `PRIVATE KEY`. */
export function formatPem(der: ArrayBuffer, label: string) {
  return `-----BEGIN ${label}-----\n${wrapBase64(bytesToBase64(new Uint8Array(der)), 64)}\n-----END ${label}-----\n`;
}
