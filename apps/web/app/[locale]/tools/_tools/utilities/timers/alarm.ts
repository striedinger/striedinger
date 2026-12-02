let audioContext: AudioContext | undefined;

/**
 * Creates the audio context during a tap, so browsers that require a gesture before playing
 * sound let the alarm ring later.
 */
export function prepareAlarmSound() {
  try {
    audioContext ??= new AudioContext();
    void audioContext.resume();
  } catch {
    audioContext = undefined;
  }
}

/** Plays three pairs of short beeps with Web Audio. */
export function playAlarmSound() {
  const context = audioContext;
  if (!context) return;
  const start = context.currentTime + 0.05;
  for (let group = 0; group < 3; group += 1) {
    for (let beep = 0; beep < 2; beep += 1) {
      const at = start + group * 0.9 + beep * 0.22;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = "sine";
      oscillator.frequency.value = 880;
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(0.25, at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, at + 0.16);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(at);
      oscillator.stop(at + 0.18);
    }
  }
}

/** Shows a system notification while the page is in the background, if allowed. */
export function notifyInBackground(title: string, body: string) {
  if (document.visibilityState === "visible" || !canNotify()) return;
  try {
    const notification = new Notification(title, { body, tag: "timers" });
    notification.addEventListener("click", function focusPage() {
      window.focus();
      notification.close();
    });
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
  }
}

function canNotify() {
  return "Notification" in globalThis && Notification.permission === "granted";
}
