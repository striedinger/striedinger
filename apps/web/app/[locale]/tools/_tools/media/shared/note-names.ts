const noteNames = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"] as const;

export interface MusicalNote {
  readonly cents: number;
  readonly label: string;
  readonly midi: number;
}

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

export function midiNoteLabel(midi: number) {
  return `${noteNames[((midi % 12) + 12) % 12] ?? "C"}${Math.floor(midi / 12) - 1}`;
}
