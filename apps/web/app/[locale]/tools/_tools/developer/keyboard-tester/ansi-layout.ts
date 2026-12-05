export interface LayoutKey {
  code: string;
  label: string;
  /** Width in key units, where a letter key is 1. */
  width?: number;
}

/** How many key units wide a key is. */
export function getKeyWidth(key: LayoutKey) {
  return key.width ?? 1;
}

function letters(text: string) {
  return text.split("").map(function toKey(letter): LayoutKey {
    return { code: `Key${letter}`, label: letter };
  });
}

/** The main block of a US ANSI keyboard, row by row, identified by `KeyboardEvent.code`. */
export const ansiRows: readonly (readonly LayoutKey[])[] = [
  [
    { code: "Escape", label: "Esc", width: 1.5 },
    ...Array.from({ length: 12 }, function toFunctionKey(_, index): LayoutKey {
      return { code: `F${index + 1}`, label: `F${index + 1}` };
    }),
    { code: "Delete", label: "Del", width: 1.5 },
  ],
  [
    { code: "Backquote", label: "`" },
    ..."1234567890".split("").map(function toDigit(digit): LayoutKey {
      return { code: `Digit${digit}`, label: digit };
    }),
    { code: "Minus", label: "-" },
    { code: "Equal", label: "=" },
    { code: "Backspace", label: "⌫", width: 2 },
  ],
  [
    { code: "Tab", label: "Tab", width: 1.5 },
    ...letters("QWERTYUIOP"),
    { code: "BracketLeft", label: "[" },
    { code: "BracketRight", label: "]" },
    { code: "Backslash", label: "\\", width: 1.5 },
  ],
  [
    { code: "CapsLock", label: "Caps", width: 1.75 },
    ...letters("ASDFGHJKL"),
    { code: "Semicolon", label: ";" },
    { code: "Quote", label: "'" },
    { code: "Enter", label: "Enter", width: 2.25 },
  ],
  [
    { code: "ShiftLeft", label: "Shift", width: 2.25 },
    ...letters("ZXCVBNM"),
    { code: "Comma", label: "," },
    { code: "Period", label: "." },
    { code: "Slash", label: "/" },
    { code: "ShiftRight", label: "Shift", width: 2.75 },
  ],
  [
    { code: "ControlLeft", label: "Ctrl", width: 1.25 },
    { code: "AltLeft", label: "Alt", width: 1.25 },
    { code: "MetaLeft", label: "Meta", width: 1.25 },
    { code: "Space", label: "", width: 5.25 },
    { code: "MetaRight", label: "Meta" },
    { code: "AltRight", label: "Alt" },
    { code: "ArrowLeft", label: "←" },
    { code: "ArrowUp", label: "↑" },
    { code: "ArrowDown", label: "↓" },
    { code: "ArrowRight", label: "→" },
  ],
];
