import { randomBelow, shuffle, type RandomSource } from "../../utilities/randomizer/secure-random";

const passwordCharacterSets = {
  upper: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  lower: "abcdefghijklmnopqrstuvwxyz",
  digits: "0123456789",
  symbols: "!@#$%^&*()-_=+[]{};:,.<>/?~",
} as const;

export type PasswordCharacterSet = keyof typeof passwordCharacterSets;

const ambiguousCharacters = "Il1|O0o`'\";:,.";

export interface PasswordOptions {
  exclude: string;
  excludeAmbiguous: boolean;
  length: number;
  requireEach: boolean;
  sets: ReadonlySet<PasswordCharacterSet>;
}

/** The characters each chosen set contributes after exclusions; empty sets are dropped. */
function getPasswordPools(options: PasswordOptions) {
  const excluded = new Set(
    Array.from(`${options.exclude}${options.excludeAmbiguous ? ambiguousCharacters : ""}`),
  );
  return (Object.keys(passwordCharacterSets) as PasswordCharacterSet[])
    .filter(function isChosen(set) {
      return options.sets.has(set);
    })
    .map(function removeExcluded(set) {
      return Array.from(passwordCharacterSets[set])
        .filter(function isAllowed(character) {
          return !excluded.has(character);
        })
        .join("");
    })
    .filter(Boolean);
}

/** A random password, or `undefined` when no characters are allowed. */
export function generatePassword(options: PasswordOptions, random?: RandomSource) {
  const pools = getPasswordPools(options);
  const alphabet = pools.join("");
  if (!alphabet || options.length < 1) return undefined;
  const characters: string[] = [];
  if (options.requireEach && options.length >= pools.length) {
    for (const pool of pools) characters.push(pool.charAt(randomBelow(pool.length, random)));
  }
  while (characters.length < options.length) {
    characters.push(alphabet.charAt(randomBelow(alphabet.length, random)));
  }
  return shuffle(characters, random).join("");
}

/** Bits of entropy of a password drawn uniformly from the allowed characters. */
export function getPasswordEntropy(options: PasswordOptions) {
  const size = getPasswordPools(options).join("").length;
  return size > 1 ? options.length * Math.log2(size) : 0;
}

export interface PassphraseOptions {
  capitalize: boolean;
  includeNumber: boolean;
  includeSymbol: boolean;
  separator: string;
  wordCount: number;
}

const passphraseSymbols = "!@#$%&*?";

/** A passphrase of random words, with an optional digit and symbol appended to random words. */
export function generatePassphrase(
  options: PassphraseOptions,
  words: readonly string[],
  random?: RandomSource,
) {
  const chosen = Array.from({ length: options.wordCount }, function pickWord() {
    const word = words[randomBelow(words.length, random)] ?? "";
    return options.capitalize ? word.charAt(0).toUpperCase() + word.slice(1) : word;
  });
  if (options.includeNumber) {
    const index = randomBelow(chosen.length, random);
    chosen[index] = `${chosen[index] ?? ""}${randomBelow(10, random)}`;
  }
  if (options.includeSymbol) {
    const index = randomBelow(chosen.length, random);
    chosen[index] =
      `${chosen[index] ?? ""}${passphraseSymbols.charAt(randomBelow(passphraseSymbols.length, random))}`;
  }
  return chosen.join(options.separator);
}

/** Bits of entropy of a passphrase: each word, plus the digit and symbol and where they went. */
export function getPassphraseEntropy(options: PassphraseOptions, wordListSize: number) {
  const placement = Math.log2(options.wordCount);
  return (
    options.wordCount * Math.log2(wordListSize) +
    (options.includeNumber ? Math.log2(10) + placement : 0) +
    (options.includeSymbol ? Math.log2(passphraseSymbols.length) + placement : 0)
  );
}

const commonPins = new Set([
  "1234",
  "0000",
  "1111",
  "1212",
  "7777",
  "1004",
  "2000",
  "4444",
  "2222",
  "6969",
  "9999",
  "3333",
  "5555",
  "6666",
  "1122",
  "1313",
  "8888",
  "4321",
  "2001",
  "1010",
  "0852",
  "2580",
  "123456",
  "654321",
  "121212",
  "112233",
  "123123",
  "696969",
  "159753",
  "147258",
  "789456",
]);

/** Whether a PIN is easy to guess: one repeated digit, a run, a repeated pair, a year, or a common choice. */
export function isWeakPin(pin: string) {
  if (commonPins.has(pin) || /^(\d)\1+$/.test(pin) || /^(\d\d)\1+$/.test(pin)) return true;
  if (pin.length === 4 && /^(19|20)\d\d$/.test(pin)) return true;
  const steps = new Set<number>();
  for (let index = 1; index < pin.length; index += 1) {
    steps.add((Number(pin.charAt(index)) - Number(pin.charAt(index - 1)) + 10) % 10);
  }
  return steps.size === 1 && (steps.has(1) || steps.has(9));
}

/** A random PIN, redrawn while it is weak when asked. */
export function generatePin(length: number, avoidWeak: boolean, random?: RandomSource) {
  for (;;) {
    let pin = "";
    for (let index = 0; index < length; index += 1) pin += String(randomBelow(10, random));
    if (!avoidWeak || !isWeakPin(pin)) return pin;
  }
}
