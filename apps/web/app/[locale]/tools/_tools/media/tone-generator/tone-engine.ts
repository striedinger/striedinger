import type { DtmfKey, SweepScale, ToneChannel, ToneWaveform } from "./tone-signals";

import { binauralFrequencies, dtmfFrequencies } from "./tone-signals";

const fadeSeconds = 0.04;

interface ToneSettings {
  channel: ToneChannel;
  frequency: number;
  waveform: ToneWaveform;
}

interface SweepSettings {
  channel: ToneChannel;
  end: number;
  loop: boolean;
  scale: SweepScale;
  seconds: number;
  start: number;
  waveform: ToneWaveform;
}

/** Converts a 0–1 volume control to a gain that feels even across its range. */
export function volumeToGain(volume: number) {
  return Math.min(1, Math.max(0, volume)) ** 2;
}

function channelToPan(channel: ToneChannel) {
  return channel === "left" ? -1 : channel === "right" ? 1 : 0;
}

/**
 * Plays tones live with Web Audio. Every sound fades in and out over a few milliseconds so
 * starting, stopping, and changing never click.
 */
export function createToneEngine() {
  const context = new AudioContext();
  const master = context.createGain();
  master.gain.value = 0;
  master.connect(context.destination);
  let volume = 0;
  let nodes: AudioScheduledSourceNode[] = [];
  let sweepTimer = 0;
  let oscillator: OscillatorNode | null = null;
  let panner: StereoPannerNode | null = null;

  function fadeTo(gain: number) {
    const now = context.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setValueAtTime(master.gain.value, now);
    master.gain.linearRampToValueAtTime(gain, now + fadeSeconds);
  }

  function stopSources() {
    window.clearInterval(sweepTimer);
    const stopAt = context.currentTime + fadeSeconds + 0.01;
    for (const node of nodes) {
      try {
        node.stop(stopAt);
      } catch {}
    }
    nodes = [];
    oscillator = null;
    panner = null;
  }

  function createOscillator(waveform: ToneWaveform, frequency: number, channel: ToneChannel) {
    const source = context.createOscillator();
    source.type = waveform;
    source.frequency.value = frequency;
    const pan = context.createStereoPanner();
    pan.pan.value = channelToPan(channel);
    source.connect(pan).connect(master);
    nodes.push(source);
    return { pan, source };
  }

  function begin() {
    void context.resume();
    stopSources();
    fadeTo(volume);
  }

  return {
    close() {
      stopSources();
      void context.close();
    },
    /** Plays a key's two tones until `stop`, or for `seconds` when given. */
    playDtmfKey(key: DtmfKey, seconds?: number) {
      begin();
      const { high, low } = dtmfFrequencies(key);
      for (const frequency of [low, high]) {
        const { source } = createOscillator("sine", frequency, "both");
        source.start();
        if (seconds !== undefined) source.stop(context.currentTime + seconds);
      }
    },
    /** Plays a number's keys in turn, each tone shaped with its own short fades. */
    playDtmfSequence(keys: readonly DtmfKey[], toneSeconds: number, gapSeconds: number) {
      begin();
      const start = context.currentTime + 0.05;
      for (const [index, key] of keys.entries()) {
        const at = start + index * (toneSeconds + gapSeconds);
        const envelope = context.createGain();
        envelope.gain.setValueAtTime(0, at);
        envelope.gain.linearRampToValueAtTime(0.5, at + 0.005);
        envelope.gain.setValueAtTime(0.5, at + toneSeconds - 0.005);
        envelope.gain.linearRampToValueAtTime(0, at + toneSeconds);
        envelope.connect(master);
        const { high, low } = dtmfFrequencies(key);
        for (const frequency of [low, high]) {
          const source = context.createOscillator();
          source.frequency.value = frequency;
          source.connect(envelope);
          source.start(at);
          source.stop(at + toneSeconds);
          nodes.push(source);
        }
      }
      return keys.length * (toneSeconds + gapSeconds);
    },
    setVolume(nextVolume: number) {
      volume = volumeToGain(nextVolume);
      if (nodes.length > 0) fadeTo(volume);
    },
    startBinaural(base: number, beat: number) {
      begin();
      const { left, right } = binauralFrequencies(base, beat);
      createOscillator("sine", left, "left").source.start();
      createOscillator("sine", right, "right").source.start();
    },
    startSweep({ channel, end, loop, scale, seconds, start, waveform }: SweepSettings) {
      begin();
      const created = createOscillator(waveform, start, channel);
      const frequency = created.source.frequency;
      let cycleStart = context.currentTime;
      function scheduleCycle(at: number) {
        frequency.setValueAtTime(start, at);
        if (scale === "linear") frequency.linearRampToValueAtTime(end, at + seconds);
        else frequency.exponentialRampToValueAtTime(end, at + seconds);
      }
      scheduleCycle(cycleStart);
      created.source.start();
      if (loop) {
        cycleStart += seconds;
        scheduleCycle(cycleStart);
        sweepTimer = window.setInterval(function scheduleAhead() {
          while (cycleStart < context.currentTime + 2) {
            cycleStart += seconds;
            scheduleCycle(cycleStart);
          }
        }, 500);
      } else {
        master.gain.setValueAtTime(volume, cycleStart + seconds - fadeSeconds);
        master.gain.linearRampToValueAtTime(0, cycleStart + seconds);
        created.source.stop(cycleStart + seconds + 0.01);
      }
      return seconds;
    },
    startTone({ channel, frequency, waveform }: ToneSettings) {
      begin();
      const created = createOscillator(waveform, frequency, channel);
      created.source.start();
      oscillator = created.source;
      panner = created.pan;
    },
    stop() {
      fadeTo(0);
      stopSources();
    },
    /** Glides a playing tone to new settings without restarting it. */
    updateTone({ channel, frequency, waveform }: ToneSettings) {
      if (!oscillator || !panner) return;
      oscillator.type = waveform;
      oscillator.frequency.setTargetAtTime(frequency, context.currentTime, 0.015);
      panner.pan.setTargetAtTime(channelToPan(channel), context.currentTime, 0.015);
    },
  };
}

export type ToneEngine = ReturnType<typeof createToneEngine>;
