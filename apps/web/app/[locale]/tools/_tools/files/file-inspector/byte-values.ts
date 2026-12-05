/** One interpretation of the bytes at an offset, such as `UInt16 LE`. */
export interface ByteValue {
  label: string;
  value: string;
}

const numericReaders = [
  [
    "Int8",
    1,
    function readInt8(view: DataView) {
      return String(view.getInt8(0));
    },
  ],
  [
    "UInt8",
    1,
    function readUint8(view: DataView) {
      return String(view.getUint8(0));
    },
  ],
  [
    "Int16 LE",
    2,
    function readInt16Le(view: DataView) {
      return String(view.getInt16(0, true));
    },
  ],
  [
    "Int16 BE",
    2,
    function readInt16Be(view: DataView) {
      return String(view.getInt16(0));
    },
  ],
  [
    "UInt16 LE",
    2,
    function readUint16Le(view: DataView) {
      return String(view.getUint16(0, true));
    },
  ],
  [
    "UInt16 BE",
    2,
    function readUint16Be(view: DataView) {
      return String(view.getUint16(0));
    },
  ],
  [
    "Int32 LE",
    4,
    function readInt32Le(view: DataView) {
      return String(view.getInt32(0, true));
    },
  ],
  [
    "Int32 BE",
    4,
    function readInt32Be(view: DataView) {
      return String(view.getInt32(0));
    },
  ],
  [
    "UInt32 LE",
    4,
    function readUint32Le(view: DataView) {
      return String(view.getUint32(0, true));
    },
  ],
  [
    "UInt32 BE",
    4,
    function readUint32Be(view: DataView) {
      return String(view.getUint32(0));
    },
  ],
  [
    "Int64 LE",
    8,
    function readInt64Le(view: DataView) {
      return String(view.getBigInt64(0, true));
    },
  ],
  [
    "Int64 BE",
    8,
    function readInt64Be(view: DataView) {
      return String(view.getBigInt64(0));
    },
  ],
  [
    "UInt64 LE",
    8,
    function readUint64Le(view: DataView) {
      return String(view.getBigUint64(0, true));
    },
  ],
  [
    "UInt64 BE",
    8,
    function readUint64Be(view: DataView) {
      return String(view.getBigUint64(0));
    },
  ],
  [
    "Float32 LE",
    4,
    function readFloat32Le(view: DataView) {
      return formatFloat(view.getFloat32(0, true));
    },
  ],
  [
    "Float32 BE",
    4,
    function readFloat32Be(view: DataView) {
      return formatFloat(view.getFloat32(0));
    },
  ],
  [
    "Float64 LE",
    8,
    function readFloat64Le(view: DataView) {
      return formatFloat(view.getFloat64(0, true));
    },
  ],
  [
    "Float64 BE",
    8,
    function readFloat64Be(view: DataView) {
      return formatFloat(view.getFloat64(0));
    },
  ],
] as const;

function formatFloat(value: number) {
  return Number.isInteger(value)
    ? String(value)
    : value.toPrecision(9).replace(/\.?0+(?:e|$)/, function trimZeros(match) {
        return match.endsWith("e") ? "e" : "";
      });
}

/**
 * Reads the bytes from an offset as every common integer and float width in both byte
 * orders. Widths that run past the available bytes are left out.
 */
export function readNumericValues(bytes: Uint8Array): ByteValue[] {
  return numericReaders.flatMap(function readValue([label, width, read]) {
    if (bytes.length < width) return [];
    const view = new DataView(bytes.buffer, bytes.byteOffset, width);
    return [{ label, value: read(view) }];
  });
}

/** The byte as eight binary digits, such as `0100 0001`. */
export function formatBinary(byte: number) {
  const digits = byte.toString(2).padStart(8, "0");
  return `${digits.slice(0, 4)} ${digits.slice(4)}`;
}

/** The UTF-8 character that starts at the first byte, or `null` if it does not start one. */
export function decodeUtf8Character(bytes: Uint8Array): string | null {
  const first = bytes[0];
  if (first === undefined) return null;
  const length =
    first < 0x80
      ? 1
      : first >> 5 === 0b110
        ? 2
        : first >> 4 === 0b1110
          ? 3
          : first >> 3 === 0b11110
            ? 4
            : 0;
  if (length === 0 || bytes.length < length) return null;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, length));
  } catch {
    return null;
  }
}
