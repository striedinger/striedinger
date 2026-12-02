import type { AudioClip } from "./audio-clip";

/** 16 and 24 are integer PCM; 32 is IEEE floating point. */
export type WavBitDepth = 16 | 24 | 32;

export const wavBitDepths = [16, 24, 32] as const satisfies readonly WavBitDepth[];

const pcmFormat = 1;
const floatFormat = 3;

/** Encodes a clip as a RIFF WAVE file with interleaved samples. */
export function encodeWav(clip: AudioClip, bitDepth: WavBitDepth = 16) {
  const channelCount = Math.max(1, clip.channels.length);
  const frameCount = clip.channels[0]?.length ?? 0;
  const bytesPerSample = bitDepth / 8;
  const blockAlign = channelCount * bytesPerSample;
  const dataSize = frameCount * blockAlign;
  const isFloat = bitDepth === 32;
  const formatChunkSize = isFloat ? 18 : 16;
  const headerSize = 12 + 8 + formatChunkSize + (isFloat ? 12 : 0) + 8;
  const buffer = new ArrayBuffer(headerSize + dataSize + (dataSize % 2));
  const view = new DataView(buffer);
  let offset = 0;

  function writeText(text: string) {
    for (const character of text) {
      view.setUint8(offset, character.codePointAt(0) ?? 0);
      offset += 1;
    }
  }
  function writeUint32(value: number) {
    view.setUint32(offset, value, true);
    offset += 4;
  }
  function writeUint16(value: number) {
    view.setUint16(offset, value, true);
    offset += 2;
  }

  writeText("RIFF");
  writeUint32(buffer.byteLength - 8);
  writeText("WAVE");
  writeText("fmt ");
  writeUint32(formatChunkSize);
  writeUint16(isFloat ? floatFormat : pcmFormat);
  writeUint16(channelCount);
  writeUint32(clip.sampleRate);
  writeUint32(clip.sampleRate * blockAlign);
  writeUint16(blockAlign);
  writeUint16(bitDepth);
  if (isFloat) {
    writeUint16(0);
    writeText("fact");
    writeUint32(4);
    writeUint32(frameCount);
  }
  writeText("data");
  writeUint32(dataSize);

  for (let frame = 0; frame < frameCount; frame += 1) {
    for (let channelIndex = 0; channelIndex < channelCount; channelIndex += 1) {
      const sample = clip.channels[channelIndex]?.[frame] ?? 0;
      const clamped = Math.max(-1, Math.min(1, sample));
      if (bitDepth === 32) {
        view.setFloat32(offset, clamped, true);
      } else if (bitDepth === 16) {
        view.setInt16(
          offset,
          Math.round(clamped < 0 ? clamped * 0x80_00 : clamped * 0x7f_ff),
          true,
        );
      } else {
        const value = Math.round(clamped < 0 ? clamped * 0x80_00_00 : clamped * 0x7f_ff_ff);
        view.setUint8(offset, value & 0xff);
        view.setUint8(offset + 1, (value >> 8) & 0xff);
        view.setUint8(offset + 2, (value >> 16) & 0xff);
      }
      offset += bytesPerSample;
    }
  }
  return new Blob([buffer], { type: "audio/wav" });
}
