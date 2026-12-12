export interface VideoInfo {
  readonly audioChannels: number | null;
  readonly audioCodec: string | null;
  readonly audioSampleRate: number | null;
  readonly bitrate: number | null;
  readonly container: string;
  readonly displayHeight: number;
  readonly displayWidth: number;
  readonly duration: number;
  readonly frameRate: number | null;
  readonly mimeType: string;
  readonly rotation: number;
  readonly videoCodec: string | null;
}

class NoVideoError extends Error {}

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
