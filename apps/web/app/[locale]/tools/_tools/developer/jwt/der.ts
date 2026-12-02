/** Minimal DER encoding and decoding, enough to rewrap legacy PEM keys for WebCrypto. */

function encodeLength(length: number) {
  if (length < 0x80) return [length];
  const bytes: number[] = [];
  for (let remaining = length; remaining > 0; remaining = Math.floor(remaining / 256)) {
    bytes.unshift(remaining % 256);
  }
  return [0x80 | bytes.length, ...bytes];
}

export function encodeDer(tag: number, ...contents: readonly Uint8Array[]) {
  const length = contents.reduce(function sumLength(total, part) {
    return total + part.length;
  }, 0);
  const output = new Uint8Array([tag, ...encodeLength(length)].length + length);
  output.set([tag, ...encodeLength(length)]);
  let offset = output.length - length;
  for (const part of contents) {
    output.set(part, offset);
    offset += part.length;
  }
  return output;
}

export const derTags = {
  integer: 0x02,
  bitString: 0x03,
  octetString: 0x04,
  sequence: 0x30,
} as const;

export interface DerElement {
  tag: number;
  /** The bytes of the whole element, header included. */
  bytes: Uint8Array;
  contents: Uint8Array;
}

/** Reads one DER element at an offset, or null when the bytes are malformed. */
export function readDer(bytes: Uint8Array, offset = 0): DerElement | null {
  const tag = bytes[offset];
  const firstLength = bytes[offset + 1];
  if (tag === undefined || firstLength === undefined) return null;
  let length = firstLength;
  let headerLength = 2;
  if (firstLength & 0x80) {
    const lengthBytes = firstLength & 0x7f;
    if (lengthBytes === 0 || lengthBytes > 4) return null;
    length = 0;
    for (let index = 0; index < lengthBytes; index += 1) {
      const byte = bytes[offset + 2 + index];
      if (byte === undefined) return null;
      length = length * 256 + byte;
    }
    headerLength += lengthBytes;
  }
  const end = offset + headerLength + length;
  if (end > bytes.length) return null;
  return {
    tag,
    bytes: bytes.subarray(offset, end),
    contents: bytes.subarray(offset + headerLength, end),
  };
}

/** The elements inside a constructed element, such as the fields of a SEQUENCE. */
export function readDerChildren(contents: Uint8Array) {
  const children: DerElement[] = [];
  let offset = 0;
  while (offset < contents.length) {
    const child = readDer(contents, offset);
    if (!child) return null;
    children.push(child);
    offset += child.bytes.length;
  }
  return children;
}
