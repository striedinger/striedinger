import { base64ToBytes, bytesToBase64 } from "../shared/byte-encoding";

type EcdsaCurve = "nistp256" | "nistp384" | "nistp521";

export type SshKeyMaterial =
  | {
      readonly publicKey: Readonly<Uint8Array>;
      readonly seed: Readonly<Uint8Array>;
      readonly type: "ed25519";
    }
  | {
      readonly d: Readonly<Uint8Array>;
      readonly e: Readonly<Uint8Array>;
      readonly n: Readonly<Uint8Array>;
      readonly p: Readonly<Uint8Array>;
      readonly q: Readonly<Uint8Array>;
      readonly qi: Readonly<Uint8Array>;
      readonly type: "rsa";
    }
  | {
      readonly curve: EcdsaCurve;
      readonly d: Readonly<Uint8Array>;
      readonly publicPoint: Readonly<Uint8Array>;
      readonly type: "ecdsa";
    };

const textEncoder = new TextEncoder();

function concatBytes(...parts: readonly Readonly<Uint8Array>[]) {
  const result = new Uint8Array(
    parts.reduce(function addLength<PartType extends Uint8Array>(
      total: number,
      part: Readonly<PartType>,
    ) {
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

function sshString(value: Readonly<Uint8Array | string>) {
  const bytes = typeof value === "string" ? textEncoder.encode(value) : value;
  return concatBytes(uint32(bytes.length), bytes);
}

function sshMpint(bytes: Readonly<Uint8Array>) {
  let start = 0;
  while (start < bytes.length && bytes[start] === 0) start += 1;
  const trimmed = bytes.subarray(start);
  const needsPadding = trimmed.length > 0 && ((trimmed[0] ?? 0) & 0x80) !== 0;
  return sshString(needsPadding ? concatBytes(new Uint8Array([0]), trimmed) : trimmed);
}

function getSshKeyType(material: SshKeyMaterial) {
  switch (material.type) {
    case "ed25519":
      return "ssh-ed25519";
    case "rsa":
      return "ssh-rsa";
    case "ecdsa":
      return `ecdsa-sha2-${material.curve}`;
    default:
      throw new RangeError("Unexpected type");
  }
}

function encodeSshPublicKeyBlob(material: SshKeyMaterial) {
  const type = sshString(getSshKeyType(material));
  switch (material.type) {
    case "ed25519":
      return concatBytes(type, sshString(material.publicKey));
    case "rsa":
      return concatBytes(type, sshMpint(material.e), sshMpint(material.n));
    case "ecdsa":
      return concatBytes(type, sshString(material.curve), sshString(material.publicPoint));
    default:
      throw new RangeError("Unexpected type");
  }
}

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
    default:
      throw new RangeError("Unexpected type");
  }
}

function wrapBase64(base64: string, width: number) {
  return base64.match(new RegExp(`.{1,${width}}`, "gu"))?.join("\n") ?? "";
}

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

export async function getSshFingerprint(material: SshKeyMaterial) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new Uint8Array(encodeSshPublicKeyBlob(material)),
  );
  return `SHA256:${bytesToBase64(new Uint8Array(digest)).replace(/=+$/u, "")}`;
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

export function sshKeyMaterialFromJwk<JwkType extends JsonWebKey>(
  jwk: Readonly<JwkType>,
): SshKeyMaterial {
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

export function formatPem(der: ArrayBuffer, label: string) {
  return `-----BEGIN ${label}-----\n${wrapBase64(bytesToBase64(new Uint8Array(der)), 64)}\n-----END ${label}-----\n`;
}
