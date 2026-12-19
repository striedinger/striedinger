export type SoundEffect =
  | "beep"
  | "go"
  | "pickup"
  | "item"
  | "hit"
  | "bump"
  | "boost"
  | "turbo"
  | "land"
  | "lap"
  | "finish"
  | "blackout"
  | "gator";

interface ToneSpec {
  readonly frequency: number;
  readonly duration: number;
  readonly type: OscillatorType;
  readonly volume: number;
  readonly slide?: number;
  readonly delay?: number;
}

const effects: Readonly<Record<SoundEffect, readonly ToneSpec[]>> = {
  beep: [{ frequency: 440, duration: 0.18, type: "square", volume: 0.12 }],
  go: [{ frequency: 880, duration: 0.45, type: "square", volume: 0.14 }],
  pickup: [
    { frequency: 880, duration: 0.07, type: "square", volume: 0.07 },
    { frequency: 1320, duration: 0.09, type: "square", volume: 0.07, delay: 0.06 },
  ],
  item: [{ frequency: 520, duration: 0.2, type: "triangle", volume: 0.12, slide: 300 }],
  hit: [{ frequency: 320, duration: 0.45, type: "sawtooth", volume: 0.14, slide: -240 }],
  bump: [{ frequency: 140, duration: 0.09, type: "square", volume: 0.08 }],
  boost: [{ frequency: 420, duration: 0.35, type: "sawtooth", volume: 0.09, slide: 520 }],
  turbo: [{ frequency: 640, duration: 0.25, type: "sawtooth", volume: 0.08, slide: 640 }],
  land: [{ frequency: 110, duration: 0.14, type: "triangle", volume: 0.14, slide: -40 }],
  lap: [
    { frequency: 660, duration: 0.14, type: "square", volume: 0.1 },
    { frequency: 990, duration: 0.2, type: "square", volume: 0.1, delay: 0.12 },
  ],
  finish: [
    { frequency: 660, duration: 0.18, type: "square", volume: 0.12 },
    { frequency: 880, duration: 0.18, type: "square", volume: 0.12, delay: 0.16 },
    { frequency: 1320, duration: 0.5, type: "square", volume: 0.12, delay: 0.32 },
  ],
  blackout: [{ frequency: 90, duration: 0.9, type: "sawtooth", volume: 0.18, slide: -60 }],
  gator: [{ frequency: 80, duration: 0.6, type: "sawtooth", volume: 0.2, slide: -40 }],
};

export class GameAudio {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private engineOscillator: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private muted = false;

  get isMuted(): boolean {
    return this.muted;
  }

  unlock(): void {
    if (this.context !== null) {
      if (this.context.state === "suspended") void this.context.resume();
      return;
    }
    if (typeof AudioContext === "undefined") return;
    const context = new AudioContext();
    const master = context.createGain();
    master.gain.value = this.muted ? 0 : 0.5;
    master.connect(context.destination);
    const oscillator = context.createOscillator();
    oscillator.type = "sawtooth";
    const filter = context.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 600;
    const gain = context.createGain();
    gain.gain.value = 0;
    oscillator.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    oscillator.start();
    this.context = context;
    this.master = master;
    this.engineOscillator = oscillator;
    this.engineGain = gain;
    this.engineFilter = filter;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.master !== null) this.master.gain.value = muted ? 0 : 0.5;
  }

  setEngine(speed: number, boosting: boolean, active: boolean): void {
    if (this.context === null || this.engineOscillator === null || this.engineGain === null) return;
    const now = this.context.currentTime;
    const frequency = 46 + Math.abs(speed) * 2.1 + (boosting ? 45 : 0);
    this.engineOscillator.frequency.setTargetAtTime(frequency, now, 0.05);
    this.engineFilter?.frequency.setTargetAtTime(400 + Math.abs(speed) * 14, now, 0.08);
    this.engineGain.gain.setTargetAtTime(
      active ? 0.045 + Math.min(0.05, speed / 1200) : 0,
      now,
      0.1,
    );
  }

  play(effect: SoundEffect): void {
    const { context, master } = this;
    if (context === null || master === null) return;
    for (const tone of effects[effect]) {
      const start = context.currentTime + (tone.delay ?? 0);
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = tone.type;
      oscillator.frequency.setValueAtTime(tone.frequency, start);
      if (tone.slide !== undefined) {
        oscillator.frequency.exponentialRampToValueAtTime(
          Math.max(30, tone.frequency + tone.slide),
          start + tone.duration,
        );
      }
      gain.gain.setValueAtTime(tone.volume, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + tone.duration);
      oscillator.connect(gain);
      gain.connect(master);
      oscillator.start(start);
      oscillator.stop(start + tone.duration + 0.02);
    }
  }

  dispose(): void {
    void this.context?.close();
    this.context = null;
  }
}
