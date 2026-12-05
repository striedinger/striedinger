export interface KeyEventSnapshot {
  altKey: boolean;
  code: string;
  ctrlKey: boolean;
  isComposing: boolean;
  key: string;
  keyCode: number;
  location: number;
  metaKey: boolean;
  repeat: boolean;
  shiftKey: boolean;
  type: "keydown" | "keyup";
  which: number;
}

export type ShortcutPlatform = "mac" | "other";

const modifierKeys = new Set([
  "Shift",
  "Control",
  "Alt",
  "Meta",
  "OS",
  "AltGraph",
  "Hyper",
  "Super",
]);

const macKeySymbols: Readonly<Record<string, string>> = {
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
  Enter: "↩",
  Backspace: "⌫",
  Delete: "⌦",
  Escape: "⎋",
  Tab: "⇥",
  CapsLock: "⇪",
  PageUp: "⇞",
  PageDown: "⇟",
  Home: "↖",
  End: "↘",
  " ": "Space",
};

const otherKeyNames: Readonly<Record<string, string>> = {
  ArrowUp: "↑",
  ArrowDown: "↓",
  ArrowLeft: "←",
  ArrowRight: "→",
  Escape: "Esc",
  Delete: "Del",
  " ": "Space",
};

/** The key's name in a shortcut: the physical letter or digit when there is one, so Shift and layouts don't change it. */
function getShortcutKeyName(
  event: Pick<KeyEventSnapshot, "code" | "key">,
  platform: ShortcutPlatform,
) {
  const letter = /^Key([A-Z])$/.exec(event.code)?.[1];
  if (letter) return letter;
  const digit = /^(?:Digit|Numpad)(\d)$/.exec(event.code)?.[1];
  if (digit) return digit;
  const names = platform === "mac" ? macKeySymbols : otherKeyNames;
  const name = names[event.key];
  if (name) return name;
  return event.key.length === 1 ? event.key.toUpperCase() : event.key;
}

/**
 * Writes a key press as a shortcut: `⌃⌥⇧⌘K` on Apple platforms, `Ctrl+Alt+Shift+Win+K`
 * elsewhere. A modifier pressed alone shows just the modifiers.
 */
export function formatShortcut(
  event: Pick<KeyEventSnapshot, "altKey" | "code" | "ctrlKey" | "key" | "metaKey" | "shiftKey">,
  platform: ShortcutPlatform,
) {
  const isModifierOnly = modifierKeys.has(event.key);
  const keyName = isModifierOnly ? "" : getShortcutKeyName(event, platform);
  if (platform === "mac") {
    return `${event.ctrlKey ? "⌃" : ""}${event.altKey ? "⌥" : ""}${event.shiftKey ? "⇧" : ""}${event.metaKey ? "⌘" : ""}${keyName}`;
  }
  const parts: string[] = [];
  if (event.ctrlKey) parts.push("Ctrl");
  if (event.altKey) parts.push("Alt");
  if (event.shiftKey) parts.push("Shift");
  if (event.metaKey) parts.push("Win");
  if (keyName) parts.push(keyName);
  return parts.join("+");
}

/** Shows invisible keys by name: a space key reads `" "` as `Space`. */
export function describeKeyValue(key: string) {
  if (key === " ") return "Space";
  return key;
}

const keyLocations = ["standard", "left", "right", "numpad"] as const;

export type KeyLocation = (typeof keyLocations)[number];

export function getKeyLocation(location: number): KeyLocation {
  return keyLocations[location] ?? "standard";
}

export function snapshotKeyEvent(event: KeyboardEvent): KeyEventSnapshot {
  return {
    altKey: event.altKey,
    code: event.code,
    ctrlKey: event.ctrlKey,
    isComposing: event.isComposing,
    key: event.key,
    // oxlint-disable-next-line typescript/no-deprecated -- the tester shows the legacy value on purpose
    keyCode: event.keyCode,
    location: event.location,
    metaKey: event.metaKey,
    repeat: event.repeat,
    shiftKey: event.shiftKey,
    type: event.type === "keyup" ? "keyup" : "keydown",
    // oxlint-disable-next-line typescript/no-deprecated -- the tester shows the legacy value on purpose
    which: event.which,
  };
}
