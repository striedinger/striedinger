import { describe, expect, it } from "vitest";

import { frequencyToNote, midiNoteLabel } from "./note-names";

describe("frequencyToNote", function () {
  it("names concert pitch and middle C", function () {
    expect(frequencyToNote(440)).toEqual({ cents: 0, label: "A4", midi: 69 });
    expect(frequencyToNote(261.63)).toMatchObject({ label: "C4" });
  });

  it("reports how sharp or flat a pitch is", function () {
    expect(frequencyToNote(445)).toMatchObject({ cents: 20 });
    expect(frequencyToNote(432, 432)).toMatchObject({ label: "A4" });
  });

  it("ignores silence", function () {
    expect(frequencyToNote(0)).toBeNull();
  });
});

describe("midiNoteLabel", function () {
  it("names sharps and octaves", function () {
    expect(midiNoteLabel(61)).toBe("C♯4");
    expect(midiNoteLabel(21)).toBe("A0");
  });
});
