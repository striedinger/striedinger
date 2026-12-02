import type { MetadataTags } from "mediabunny";

import type { Id3Tags } from "./id3";

import { id3v2Length, parseId3 } from "./id3";

export interface AudioTags {
  album?: string;
  artist?: string;
  comment?: string;
  genre?: string;
  title?: string;
  track?: string;
  year?: string;
}

export interface AudioMetadata {
  /** Average bitrate in bits per second, when it can be measured. */
  bitrate: number | null;
  channelCount: number | null;
  codec: string | null;
  container: string;
  cover: Blob | null;
  duration: number;
  hasVideo: boolean;
  mimeType: string;
  sampleRate: number | null;
  /** Where the tags came from, such as `ID3v2.4`, or `null` when there are none. */
  tagFormat: string | null;
  tags: AudioTags;
}

const codecNames: Readonly<Record<string, string>> = {
  aac: "AAC",
  ac3: "AC-3",
  alaw: "A-law",
  eac3: "E-AC-3",
  flac: "FLAC",
  mp3: "MP3",
  opus: "Opus",
  ulaw: "μ-law",
  vorbis: "Vorbis",
};

/** A readable codec name, such as `AAC` or `PCM 24-bit`. */
function describeCodec(codec: string | null) {
  if (codec === null) return null;
  const pcm = /^pcm-([suf])(\d+)/.exec(codec);
  if (pcm) return `PCM ${pcm[2] ?? ""}-bit${pcm[1] === "f" ? " float" : ""}`;
  return codecNames[codec] ?? codec.toUpperCase();
}

const maximumId3Bytes = 16_000_000;

async function readId3(file: File): Promise<Id3Tags | null> {
  const header = new Uint8Array(await file.slice(0, 10).arrayBuffer());
  const length = Math.min(maximumId3Bytes, id3v2Length(header));
  const [head, tail] = await Promise.all([
    length > 0 ? file.slice(0, length).arrayBuffer() : Promise.resolve(new ArrayBuffer(0)),
    file.slice(Math.max(0, file.size - 128)).arrayBuffer(),
  ]);
  return parseId3(new Uint8Array(head), new Uint8Array(tail));
}

function pickTags(source: { [Key in keyof AudioTags]?: string | undefined }) {
  const tags: AudioTags = {};
  for (const key of ["title", "artist", "album", "year", "genre", "track", "comment"] as const) {
    const value = source[key]?.trim();
    if (value) tags[key] = value;
  }
  return tags;
}

/**
 * Reads an audio file's container, codec, and stream details with Mediabunny, and its tags:
 * ID3 for MP3s, parsed here, and the container's own tags for everything else.
 */
export async function readAudioMetadata(file: File): Promise<AudioMetadata> {
  const { ALL_FORMATS, BlobSource, Input } = await import("mediabunny");
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
  try {
    const [format, mimeType, audioTrack, videoTrack, containerTags, id3] = await Promise.all([
      input.getFormat(),
      input.getMimeType().catch(function unknownType() {
        return file.type;
      }),
      input.getPrimaryAudioTrack(),
      input.getPrimaryVideoTrack(),
      input.getMetadataTags().catch(function noTags(): MetadataTags {
        return {};
      }),
      readId3(file).catch(function noId3() {
        return null;
      }),
    ]);
    if (!audioTrack) throw new Error("The file has no audio track");
    const [codec, sampleRate, channelCount, duration, stats] = await Promise.all([
      audioTrack.getCodec(),
      audioTrack.getSampleRate(),
      audioTrack.getNumberOfChannels(),
      input.computeDuration(),
      audioTrack.computePacketStats(2000).catch(function unknownStats() {
        return null;
      }),
    ]);
    const containerImage = containerTags.images?.[0];
    const cover = id3?.picture
      ? new Blob([id3.picture.data as Uint8Array<ArrayBuffer>], { type: id3.picture.mimeType })
      : containerImage
        ? new Blob([containerImage.data as Uint8Array<ArrayBuffer>], {
            type: containerImage.mimeType,
          })
        : null;
    const tags = pickTags(
      id3 ?? {
        album: containerTags.album,
        artist: containerTags.artist,
        comment: containerTags.comment ?? containerTags.description,
        genre: containerTags.genre,
        title: containerTags.title,
        track:
          containerTags.trackNumber === undefined ? undefined : String(containerTags.trackNumber),
        year: containerTags.date?.getUTCFullYear().toString(),
      },
    );
    const measuredBitrate =
      stats && Number.isFinite(stats.averageBitrate) ? stats.averageBitrate : null;
    return {
      bitrate: measuredBitrate ?? (duration > 0 ? (file.size * 8) / duration : null),
      channelCount,
      codec: describeCodec(codec),
      container: format.name,
      cover,
      duration,
      hasVideo: videoTrack !== null,
      mimeType,
      sampleRate,
      tagFormat: id3?.version ?? (Object.keys(tags).length > 0 ? format.name : null),
      tags,
    };
  } finally {
    input.dispose();
  }
}
