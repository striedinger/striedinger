import type {
  InputAudioTrack,
  InputVideoTrack,
  WrappedAudioBuffer,
  WrappedCanvas,
} from "mediabunny";

import { AudioBufferSink, CanvasSink } from "mediabunny";

const previewLongEdge = 1280;
const audioLookahead = 1;

export interface VideoPlayback {
  readonly currentTime: number;
  readonly paused: boolean;
  dispose: () => void;
  pause: () => void;
  play: () => void;
  seek: (time: number) => void;
}

interface VideoPlaybackOptions {
  audioTrack: InputAudioTrack | null;
  canvas: HTMLCanvasElement;
  duration: number;
  height: number;
  onPausedChange: (paused: boolean) => void;
  videoTrack: InputVideoTrack;
  width: number;
}

export function createVideoPlayback({
  audioTrack,
  canvas,
  duration,
  height,
  onPausedChange,
  videoTrack,
  width,
}: VideoPlaybackOptions): VideoPlayback {
  const scale = Math.min(1, previewLongEdge / Math.max(width, height));
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext("2d");
  const videoSink = new CanvasSink(videoTrack, {
    fit: "fill",
    height: canvas.height,
    poolSize: 2,
    width: canvas.width,
  });
  const audioSink = audioTrack ? new AudioBufferSink(audioTrack) : null;
  const scheduledAudio = new Set<AudioBufferSourceNode>();

  let audioContext: AudioContext | null = null;
  let isPlaying = false;
  let isClockRunning = false;
  let startTime = 0;
  let contextStartTime = 0;
  let generation = 0;
  let animationFrame = 0;
  let nextFrame: WrappedCanvas | null = null;
  let videoFrames: AsyncGenerator<WrappedCanvas> | null = null;
  let audioBuffers: AsyncGenerator<WrappedAudioBuffer> | null = null;
  let decodersClosed: Promise<unknown> = Promise.resolve();
  let isFetchingStill = false;
  let pendingStillTime: number | null = null;

  function getTime() {
    if (!isPlaying || !isClockRunning || !audioContext) return startTime;
    return Math.min(duration, startTime + audioContext.currentTime - contextStartTime);
  }

  function draw(frame: WrappedCanvas) {
    context?.drawImage(frame.canvas, 0, 0);
  }

  function stopDecoding() {
    generation += 1;
    isClockRunning = false;
    cancelAnimationFrame(animationFrame);
    nextFrame = null;
    for (const node of scheduledAudio) node.stop();
    scheduledAudio.clear();
    decodersClosed = Promise.allSettled([
      decodersClosed,
      videoFrames?.return(undefined),
      audioBuffers?.return(undefined),
    ]);
    videoFrames = null;
    audioBuffers = null;
  }

  async function advanceFrame(run: number): Promise<void> {
    const frames = videoFrames;
    if (!frames || run !== generation) return;
    const result = await frames.next();
    if (run !== generation || (result.done ?? false)) return;
    if (result.value.timestamp <= getTime()) {
      draw(result.value);
      return advanceFrame(run);
    }
    nextFrame = result.value;
  }

  function render() {
    if (!isPlaying) return;
    if (getTime() >= duration) {
      pause();
      return;
    }
    if (nextFrame && nextFrame.timestamp <= getTime()) {
      draw(nextFrame);
      nextFrame = null;
      void advanceFrame(generation).catch(ignoreDecodeError);
    }
    animationFrame = requestAnimationFrame(render);
  }

  async function playVideo(run: number) {
    const frames = videoSink.canvases(startTime);
    videoFrames = frames;
    const first = await frames.next();
    if (run !== generation || (first.done ?? false)) return;
    draw(first.value);
    await advanceFrame(run);
  }

  async function playAudio(run: number, clock: AudioContext) {
    if (!audioSink) return;
    const buffers = audioSink.buffers(startTime);
    audioBuffers = buffers;
    for await (const { buffer, duration: bufferDuration, timestamp } of buffers) {
      if (run !== generation) return;
      const startAt = contextStartTime + timestamp - startTime;
      const offset = Math.max(0, clock.currentTime - startAt);
      if (offset < bufferDuration) {
        const node = clock.createBufferSource();
        node.buffer = buffer;
        node.connect(clock.destination);
        node.addEventListener("ended", function forgetNode() {
          scheduledAudio.delete(node);
        });
        node.start(Math.max(startAt, clock.currentTime), offset);
        scheduledAudio.add(node);
      }
      await waitUntilNear(timestamp, run);
    }
  }

  function waitUntilNear(timestamp: number, run: number) {
    return new Promise<void>(function waitForPlayhead(resolve) {
      function check() {
        if (run !== generation || timestamp - getTime() < audioLookahead) resolve();
        else setTimeout(check, 100);
      }
      check();
    });
  }

  async function showStill(time: number) {
    pendingStillTime = time;
    if (isFetchingStill) return;
    isFetchingStill = true;
    try {
      await drawPendingStill();
    } finally {
      isFetchingStill = false;
    }
  }

  async function drawPendingStill(): Promise<void> {
    await decodersClosed;
    if (pendingStillTime === null) return;
    const target = pendingStillTime;
    const run = generation;
    pendingStillTime = null;
    const frame = await videoSink.getCanvas(target);
    if (frame && run === generation && !isPlaying) draw(frame);
    return drawPendingStill();
  }

  function startPlayback() {
    const run = generation;
    void decodersClosed.then(function beginPlayback() {
      if (run !== generation || !audioContext) return undefined;
      isClockRunning = true;
      contextStartTime = audioContext.currentTime;
      void playVideo(run).catch(ignoreDecodeError);
      void playAudio(run, audioContext).catch(ignoreDecodeError);
      animationFrame = requestAnimationFrame(render);
      return undefined;
    });
  }

  function replaceAudioContext() {
    void audioContext?.close().catch(ignoreDecodeError);
    audioContext = new AudioContext();
    void audioContext.resume();
  }

  function play() {
    if (isPlaying) return;
    const audioSession = navigator.audioSession;
    if (audioSession) audioSession.type = "playback";
    if (startTime >= duration) startTime = 0;
    stopDecoding();
    replaceAudioContext();
    isPlaying = true;
    startPlayback();
    onPausedChange(false);
  }

  function pause() {
    if (!isPlaying) return;
    startTime = getTime();
    isPlaying = false;
    stopDecoding();
    onPausedChange(true);
  }

  function seek(time: number) {
    startTime = Math.min(Math.max(0, time), duration);
    stopDecoding();
    if (isPlaying) startPlayback();
    else void showStill(startTime).catch(ignoreDecodeError);
  }

  void showStill(0).catch(ignoreDecodeError);

  return {
    get currentTime() {
      return getTime();
    },
    get paused() {
      return !isPlaying;
    },
    dispose() {
      isPlaying = false;
      stopDecoding();
      void audioContext?.close().catch(ignoreDecodeError);
    },
    pause,
    play,
    seek,
  };
}

function ignoreDecodeError() {
  return undefined;
}

declare global {
  interface Navigator {
    audioSession?: { type: string };
  }
}
