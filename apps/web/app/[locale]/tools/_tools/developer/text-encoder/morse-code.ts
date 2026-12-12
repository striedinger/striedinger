import { fail, succeed, type CodecResult } from "./codec-result";

const morseByCharacter: ReadonlyMap<string, string> = new Map([
  ["A", ".-"],
  ["B", "-..."],
  ["C", "-.-."],
  ["D", "-.."],
  ["E", "."],
  ["F", "..-."],
  ["G", "--."],
  ["H", "...."],
  ["I", ".."],
  ["J", ".---"],
  ["K", "-.-"],
  ["L", ".-.."],
  ["M", "--"],
  ["N", "-."],
  ["O", "---"],
  ["P", ".--."],
  ["Q", "--.-"],
  ["R", ".-."],
  ["S", "..."],
  ["T", "-"],
  ["U", "..-"],
  ["V", "...-"],
  ["W", ".--"],
  ["X", "-..-"],
  ["Y", "-.--"],
  ["Z", "--.."],
  ["0", "-----"],
  ["1", ".----"],
  ["2", "..---"],
  ["3", "...--"],
  ["4", "....-"],
  ["5", "....."],
  ["6", "-...."],
  ["7", "--..."],
  ["8", "---.."],
  ["9", "----."],
  [".", ".-.-.-"],
  [",", "--..--"],
  ["?", "..--.."],
  ["'", ".----."],
  ["!", "-.-.--"],
  ["/", "-..-."],
  ["(", "-.--."],
  [")", "-.--.-"],
  ["&", ".-..."],
  [":", "---..."],
  [";", "-.-.-."],
  ["=", "-...-"],
  ["+", ".-.-."],
  ["-", "-....-"],
  ["_", "..--.-"],
  ['"', ".-..-."],
  ["$", "...-..-"],
  ["@", ".--.-."],
]);

const characterByMorse = new Map(
  Array.from(morseByCharacter, function invertEntry([character, code]: readonly [string, string]) {
    return [code, character] as const;
  }),
);

export function encodeMorse(text: string): CodecResult {
  const unsupported = new Set<string>();
  const words = text
    .normalize("NFKD")
    .replaceAll(/\p{M}/gu, "")
    .toUpperCase()
    .split(/\s+/u)
    .filter(Boolean)
    .map(function encodeWord(word) {
      return Array.from(word, function encodeCharacter(character) {
        const code = morseByCharacter.get(character);
        if (code === undefined) unsupported.add(character);
        return code ?? "";
      })
        .filter(Boolean)
        .join(" ");
    });
  if (unsupported.size > 0) return fail("unsupported-morse", [...unsupported].join(" "));
  return succeed(words.join(" / "));
}

export function decodeMorse(text: string): CodecResult {
  const unknown = new Set<string>();
  const normalized = text.replaceAll(/[•·∙]/gu, ".").replaceAll(/[_−–—]/gu, "-");
  const output = normalized
    .trim()
    .split(/\s*[/|]\s*|\s{3,}|\n+/u)
    .filter(Boolean)
    .map(function decodeWord(word) {
      return word
        .split(/\s+/u)
        .filter(Boolean)
        .map(function decodeLetter(code) {
          const character = characterByMorse.get(code);
          if (character === undefined) unknown.add(code);
          return character ?? "";
        })
        .join("");
    })
    .join(" ");
  if (unknown.size > 0) return fail("unknown-morse", [...unknown].join(" "));
  return succeed(output);
}

interface MorseTone {
  readonly start: number;
  readonly duration: number;
}

export function scheduleMorseTones(morse: string, wordsPerMinute: number) {
  const unit = 1.2 / wordsPerMinute;
  const tones: MorseTone[] = [];
  let time = 0;
  const words = morse
    .trim()
    .split(/\s*\/\s*/u)
    .filter(Boolean);
  for (const [wordIndex, word] of words.entries()) {
    if (wordIndex > 0) time += 6 * unit;
    for (const [letterIndex, letter] of word.split(/\s+/u).entries()) {
      if (letterIndex > 0) time += 2 * unit;
      for (const symbol of letter) {
        const duration = symbol === "-" ? 3 * unit : unit;
        tones.push({ start: time, duration });
        time += duration + unit;
      }
    }
  }
  return { tones, duration: time };
}
