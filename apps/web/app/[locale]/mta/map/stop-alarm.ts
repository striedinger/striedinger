interface StopAlarm {
  readonly ring: () => void;
  readonly close: () => void;
}

const chimeTimes = [0, 0.22, 0.44, 1.4, 1.62, 1.84] as const;
const chimeSeconds = 0.18;

export function createStopAlarm(): StopAlarm {
  const context = typeof AudioContext === "function" ? new AudioContext() : null;
  void context?.resume();
  return {
    ring() {
      if (typeof navigator.vibrate === "function") navigator.vibrate([300, 150, 300, 150, 600]);
      if (!context) return;
      void context.resume();
      for (const [index, time] of chimeTimes.entries()) {
        const start = context.currentTime + time;
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.frequency.value = index % 3 === 2 ? 1_320 : 990;
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(0.4, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + chimeSeconds);
        oscillator.connect(gain).connect(context.destination);
        oscillator.start(start);
        oscillator.stop(start + chimeSeconds);
      }
    },
    close() {
      void context?.close();
    },
  };
}
