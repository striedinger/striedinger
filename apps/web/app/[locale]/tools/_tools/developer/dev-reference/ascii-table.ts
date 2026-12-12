export const asciiControlNames = [
  ["NUL", "Null"],
  ["SOH", "Start of Heading"],
  ["STX", "Start of Text"],
  ["ETX", "End of Text"],
  ["EOT", "End of Transmission"],
  ["ENQ", "Enquiry"],
  ["ACK", "Acknowledge"],
  ["BEL", "Bell"],
  ["BS", "Backspace"],
  ["HT", "Horizontal Tab"],
  ["LF", "Line Feed"],
  ["VT", "Vertical Tab"],
  ["FF", "Form Feed"],
  ["CR", "Carriage Return"],
  ["SO", "Shift Out"],
  ["SI", "Shift In"],
  ["DLE", "Data Link Escape"],
  ["DC1", "Device Control 1 (XON)"],
  ["DC2", "Device Control 2"],
  ["DC3", "Device Control 3 (XOFF)"],
  ["DC4", "Device Control 4"],
  ["NAK", "Negative Acknowledge"],
  ["SYN", "Synchronous Idle"],
  ["ETB", "End of Transmission Block"],
  ["CAN", "Cancel"],
  ["EM", "End of Medium"],
  ["SUB", "Substitute"],
  ["ESC", "Escape"],
  ["FS", "File Separator"],
  ["GS", "Group Separator"],
  ["RS", "Record Separator"],
  ["US", "Unit Separator"],
] as const;

export type AsciiName = (typeof asciiControlNames)[number][1] | "Space" | "Delete";

const namedEntities: Readonly<Record<number, string>> = {
  34: "&quot;",
  38: "&amp;",
  39: "&apos;",
  60: "&lt;",
  62: "&gt;",
};

export interface AsciiEntry {
  readonly binary: string;
  readonly character: string;
  readonly decimal: number;
  readonly hex: string;
  readonly html: string;
  readonly isControl: boolean;
  readonly name: AsciiName | undefined;
  readonly octal: string;
}

function describeCode(code: number): AsciiEntry {
  const control = asciiControlNames[code];
  const isControl = control !== undefined || code === 127;
  let character = String.fromCodePoint(code);
  let name: AsciiName | undefined;
  if (control) [character, name] = control;
  if (code === 32) [character, name] = ["SP", "Space"];
  if (code === 127) [character, name] = ["DEL", "Delete"];
  return {
    binary: code.toString(2).padStart(8, "0"),
    character,
    decimal: code,
    hex: code.toString(16).toUpperCase().padStart(2, "0"),
    html: namedEntities[code] ?? `&#${code};`,
    isControl,
    name,
    octal: code.toString(8).padStart(3, "0"),
  };
}

export const asciiTable: readonly AsciiEntry[] = Array.from(
  { length: 128 },
  function createEntry(_, code) {
    return describeCode(code);
  },
);
