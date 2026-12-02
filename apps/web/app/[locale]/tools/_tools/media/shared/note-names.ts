const noteNames = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"] as const;

export interface MusicalNote {
  /** How far the frequency is from the note, from -50 to 50 hundredths of a semitone. */
  cents: number;
  /** The note's name with its octave, such as `A4`. */
  label: string;
  /** The MIDI note number, with A4 = 69. */
  midi: number;
}

/** The nearest equal-tempered note to a frequency, tuned so that A4 = `referencePitch`. */
export function frequencyToNote(frequency: number, referencePitch = 440): MusicalNote | null {
  if (!(frequency > 0) || !Number.isFinite(frequency)) return null;
  const exact = 69 + 12 * Math.log2(frequency / referencePitch);
  const midi = Math.round(exact);
  const name = noteNames[((midi % 12) + 12) % 12] ?? "C";
  return {
    cents: Math.round((exact - midi) * 100),
    label: `${name}${Math.floor(midi / 12) - 1}`,
    midi,
  };
}

/** The name of a MIDI note, such as 60 → `C4`. */
export function midiNoteLabel(midi: number) {
  return `${noteNames[((midi % 12) + 12) % 12] ?? "C"}${Math.floor(midi / 12) - 1}`;
}
