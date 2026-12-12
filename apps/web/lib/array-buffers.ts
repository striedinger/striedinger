export function localBytes(bytes: Readonly<Uint8Array>): Uint8Array<ArrayBuffer> {
  const { buffer, byteOffset, length } = bytes;
  return buffer instanceof ArrayBuffer ? new Uint8Array(buffer, byteOffset, length) : bytes.slice();
}
export function localSamples(samples: Readonly<Float32Array>): Float32Array<ArrayBuffer> {
  const { buffer, byteOffset, length } = samples;
  return buffer instanceof ArrayBuffer
    ? new Float32Array(buffer, byteOffset, length)
    : samples.slice();
}
