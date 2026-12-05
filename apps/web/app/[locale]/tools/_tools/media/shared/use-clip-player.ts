"use client";

import { useEffect, useRef, useState } from "react";

import type { AudioClip } from "./audio-clip";

import { createClipPositionStore } from "./clip-position-store";

interface ActivePlayback {
  context: AudioContext;
  onEnded: () => void;
  source: AudioBufferSourceNode;
}

function releasePlayback(playback: ActivePlayback | null, frame: number) {
  cancelAnimationFrame(frame);
  if (!playback) return;
  playback.source.removeEventListener("ended", playback.onEnded);
  try {
    playback.source.stop();
  } catch {}
  void playback.context.close();
}

/**
 * Plays part of a decoded clip through Web Audio. `position` holds the playhead in clip seconds,
 * updated every animation frame while playing, in a store so that only its subscribers
 * re-render; `isPlaying` changes only when playback starts or stops.
 */
export function useClipPlayer(clip: AudioClip | null) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [position] = useState(createClipPositionStore);
  const playbackRef = useRef<ActivePlayback | null>(null);
  const frameRef = useRef(0);
  const bufferRef = useRef<{ buffer: AudioBuffer; clip: AudioClip } | null>(null);

  function stop() {
    releasePlayback(playbackRef.current, frameRef.current);
    playbackRef.current = null;
    position.set(null);
    setIsPlaying(false);
  }

  useEffect(
    function stopWhenHidden() {
      return function stopPlayback() {
        releasePlayback(playbackRef.current, frameRef.current);
        playbackRef.current = null;
        position.set(null);
        setIsPlaying(false);
      };
    },
    [position],
  );

  function play(start: number, end: number) {
    stop();
    if (!clip) return;
    const context = new AudioContext();
    let cached = bufferRef.current;
    if (cached?.clip !== clip) {
      const buffer = context.createBuffer(
        clip.channels.length,
        Math.max(1, clip.channels[0]?.length ?? 0),
        clip.sampleRate,
      );
      for (const [index, channel] of clip.channels.entries()) {
        buffer.copyToChannel(channel as Float32Array<ArrayBuffer>, index);
      }
      cached = { buffer, clip };
      bufferRef.current = cached;
    }
    const source = context.createBufferSource();
    source.buffer = cached.buffer;
    source.connect(context.destination);
    const startedAt = context.currentTime;
    const length = Math.max(0, end - start);
    source.start(startedAt, start, length);
    source.addEventListener("ended", stop, { once: true });
    playbackRef.current = { context, onEnded: stop, source };
    position.set(start);
    setIsPlaying(true);
    function tick() {
      position.set(start + Math.min(length, context.currentTime - startedAt));
      frameRef.current = requestAnimationFrame(tick);
    }
    frameRef.current = requestAnimationFrame(tick);
  }

  return { isPlaying, play, position, stop };
}
