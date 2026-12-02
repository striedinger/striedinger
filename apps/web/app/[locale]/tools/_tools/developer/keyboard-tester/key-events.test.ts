import { describe, expect, it } from "vitest";

import { ansiRows, getKeyWidth } from "./ansi-layout";
import { formatShortcut, getKeyLocation } from "./key-events";

const noModifiers = { altKey: false, ctrlKey: false, metaKey: false, shiftKey: false };

describe("formatShortcut", function () {
  it("uses Apple symbols in the standard modifier order", function () {
    expect(
      formatShortcut(
        { ...noModifiers, key: "K", code: "KeyK", metaKey: true, shiftKey: true },
        "mac",
      ),
    ).toBe("⇧⌘K");
    expect(
      formatShortcut({ ...noModifiers, key: "Enter", code: "Enter", ctrlKey: true }, "mac"),
    ).toBe("⌃↩");
  });

  it("uses names joined by plus signs elsewhere", function () {
    expect(
      formatShortcut(
        { ...noModifiers, key: "@", code: "Digit2", ctrlKey: true, shiftKey: true },
        "other",
      ),
    ).toBe("Ctrl+Shift+2");
    expect(
      formatShortcut({ ...noModifiers, key: "Shift", code: "ShiftLeft", shiftKey: true }, "other"),
    ).toBe("Shift");
  });

  it("names locations and lays out every row 15 units wide", function () {
    expect(getKeyLocation(3)).toBe("numpad");
    for (const row of ansiRows) {
      const width = row.reduce(function addWidth(total, key) {
        return total + getKeyWidth(key);
      }, 0);
      expect(width).toBe(15);
    }
  });
});
