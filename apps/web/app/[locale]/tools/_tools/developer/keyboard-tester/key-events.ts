import { hasText } from "../../../../../../lib/values";
export interface KeyEventSnapshot {
  readonly altKey: boolean;
  readonly code: string;
  readonly ctrlKey: boolean;
  readonly isComposing: boolean;
  readonly key: string;
  readonly keyCode: number;
  readonly location: number;
  readonly metaKey: boolean;
  readonly repeat: boolean;
  readonly shiftKey: boolean;
  readonly type: "keydown" | "keyup";
  readonly which: number;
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

function getShortcutKeyName(
  event: Pick<KeyEventSnapshot, "code" | "key">,
  platform: ShortcutPlatform,
) {
  const letter = /^Key([A-Z])$/u.exec(event.code)?.[1];
  if (hasText(letter)) return letter;
  const digit = /^(?:Digit|Numpad)(\d)$/u.exec(event.code)?.[1];
  if (hasText(digit)) return digit;
  const names = platform === "mac" ? macKeySymbols : otherKeyNames;
  const name = names[event.key];
  if (hasText(name)) return name;
  return event.key.length === 1 ? event.key.toUpperCase() : event.key;
}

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

export function describeKeyValue(key: string) {
  if (key === " ") return "Space";
  return key;
}

const keyLocations = ["standard", "left", "right", "numpad"] as const;

export type KeyLocation = (typeof keyLocations)[number];

export function getKeyLocation(location: number): KeyLocation {
  return keyLocations[location] ?? "standard";
}

function readLegacyCode(event: object, property: "keyCode" | "which") {
  const code: unknown = Reflect.get(event, property);
  return typeof code === "number" && Number.isFinite(code) ? code : 0;
}

export function snapshotKeyEvent<EventType extends KeyboardEvent>(
  event: Readonly<EventType>,
): KeyEventSnapshot {
  return {
    altKey: event.altKey,
    code: event.code,
    ctrlKey: event.ctrlKey,
    isComposing: event.isComposing,
    key: event.key,

    keyCode: readLegacyCode(event, "keyCode"),
    location: event.location,
    metaKey: event.metaKey,
    repeat: event.repeat,
    shiftKey: event.shiftKey,
    type: event.type === "keyup" ? "keyup" : "keydown",

    which: readLegacyCode(event, "which"),
  };
}
