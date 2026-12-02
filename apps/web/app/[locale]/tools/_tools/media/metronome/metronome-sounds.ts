import type { TickKind } from "./metronome-schedule";

export const metronomeSounds = ["click", "wood", "beep", "hi-hat"] as const;
export type MetronomeSound = (typeof metronomeSounds)[number];

const pitchByKind = {
  accent: 1.5,
  beat: 1,
  secondary: 1.25,
  subdivision: 0.8,
} as const satisfies Record<TickKind, number>;
const levelByKind = {
  accent: 1,
  beat: 0.7,
  secondary: 0.85,
  subdivision: 0.4,
} as const satisfies Record<TickKind, number>;

/** A short burst of white noise for the hi-hat sound, made once per audio context. */
export function createNoiseBurst(context: BaseAudioContext) {
  const buffer = context.createBuffer(1, Math.round(context.sampleRate * 0.08), context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let index = 0; index < data.length; index += 1) data[index] = Math.random() * 2 - 1;
  return buffer;
}

/** Schedules one metronome sound at an exact time on the audio clock. */
export function scheduleSound(
  context: BaseAudioContext,
  destination: AudioNode,
  sound: MetronomeSound,
  kind: TickKind,
  time: number,
  noise: AudioBuffer,
) {
  const envelope = context.createGain();
  const level = levelByKind[kind];
  const pitch = pitchByKind[kind];
  envelope.connect(destination);
  if (sound === "hi-hat") {
    const source = context.createBufferSource();
    source.buffer = noise;
    const filter = context.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.value = 6000 * pitch;
    source.connect(filter).connect(envelope);
    envelope.gain.setValueAtTime(level, time);
    envelope.gain.exponentialRampToValueAtTime(0.001, time + 0.06);
    source.start(time);
    source.stop(time + 0.08);
    return;
  }
  const oscillator = context.createOscillator();
  const decay = sound === "beep" ? 0.12 : sound === "wood" ? 0.05 : 0.03;
  oscillator.type = sound === "click" ? "square" : "sine";
  oscillator.frequency.value = (sound === "wood" ? 700 : sound === "beep" ? 880 : 1000) * pitch;
  oscillator.connect(envelope);
  envelope.gain.setValueAtTime(0, time);
  envelope.gain.linearRampToValueAtTime(level * (sound === "click" ? 0.5 : 1), time + 0.002);
  envelope.gain.exponentialRampToValueAtTime(0.001, time + decay);
  oscillator.start(time);
  oscillator.stop(time + decay + 0.01);
}
