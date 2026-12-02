/** What the video tools need to know about an opened video. */
export interface VideoInfo {
  audioChannels: number | null;
  audioCodec: string | null;
  audioSampleRate: number | null;
  /** Average total bitrate in bits per second. */
  bitrate: number | null;
  container: string;
  /** Upright frame size, with the file's rotation applied. */
  displayHeight: number;
  displayWidth: number;
  duration: number;
  frameRate: number | null;
  mimeType: string;
  rotation: number;
  videoCodec: string | null;
}

class NoVideoError extends Error {}

/** Reads a video's container, codecs, frame size, rate, and duration with Mediabunny. */
export async function readVideoInfo(file: File): Promise<VideoInfo> {
  const { ALL_FORMATS, BlobSource, Input } = await import("mediabunny");
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
  try {
    const [format, mimeType, videoTrack, audioTrack, duration] = await Promise.all([
      input.getFormat(),
      input.getMimeType(),
      input.getPrimaryVideoTrack(),
      input.getPrimaryAudioTrack(),
      input.computeDuration(),
    ]);
    if (!videoTrack) throw new NoVideoError("The file has no video track");
    const [
      videoCodec,
      displayWidth,
      displayHeight,
      rotation,
      stats,
      audioCodec,
      audioChannels,
      audioSampleRate,
    ] = await Promise.all([
      videoTrack.getCodec(),
      videoTrack.getDisplayWidth(),
      videoTrack.getDisplayHeight(),
      videoTrack.getRotation(),
      videoTrack.computePacketStats(120).catch(function unknownStats() {
        return null;
      }),
      audioTrack ? audioTrack.getCodec() : null,
      audioTrack ? audioTrack.getNumberOfChannels() : null,
      audioTrack ? audioTrack.getSampleRate() : null,
    ]);
    return {
      audioChannels,
      audioCodec,
      audioSampleRate,
      bitrate: duration > 0 ? (file.size * 8) / duration : null,
      container: format.name,
      displayHeight,
      displayWidth,
      duration,
      frameRate: stats && Number.isFinite(stats.averagePacketRate) ? stats.averagePacketRate : null,
      mimeType,
      rotation,
      videoCodec,
    };
  } finally {
    input.dispose();
  }
}
