export type StrengthLevel = 0 | 1 | 2 | 3 | 4;

export type PasswordWarning =
  | "common"
  | "dictionaryWord"
  | "keyboard"
  | "repeat"
  | "sequence"
  | "year"
  | "short"
  | "singleClass";

export interface PasswordAnalysis {
  entropy: number;
  level: StrengthLevel;
  warnings: PasswordWarning[];
}

/** The strength level for bits of entropy, from very weak to very strong. */
export function getStrengthLevel(entropy: number): StrengthLevel {
  if (entropy < 28) return 0;
  if (entropy < 36) return 1;
  if (entropy < 60) return 2;
  if (entropy < 80) return 3;
  return 4;
}

/** Guesses per second of a fast offline attack against a leaked, quickly hashed password. */
const offlineGuessesPerSecond = 1e10;

/** The average time to find a password by guessing: half the search space at the given rate. */
export function estimateCrackSeconds(entropy: number, guessesPerSecond = offlineGuessesPerSecond) {
  return 2 ** Math.max(0, entropy - 1) / guessesPerSecond;
}

export type CrackTime =
  | { kind: "instant" }
  | { kind: "centuries" }
  | {
      kind: "duration";
      unit: "second" | "minute" | "hour" | "day" | "month" | "year";
      value: number;
    };

/** Rounds a crack time to the largest sensible unit. */
export function describeCrackTime(seconds: number): CrackTime {
  if (seconds < 1) return { kind: "instant" };
  const units = [
    ["year", 31_557_600],
    ["month", 2_629_800],
    ["day", 86_400],
    ["hour", 3_600],
    ["minute", 60],
    ["second", 1],
  ] as const;
  if (seconds >= 100 * 31_557_600) return { kind: "centuries" };
  for (const [unit, size] of units) {
    if (seconds >= size) return { kind: "duration", unit, value: Math.round(seconds / size) };
  }
  return { kind: "instant" };
}

const commonPasswords = [
  "123456",
  "password",
  "12345678",
  "qwerty",
  "123456789",
  "12345",
  "1234",
  "111111",
  "1234567",
  "dragon",
  "123123",
  "baseball",
  "abc123",
  "football",
  "monkey",
  "letmein",
  "696969",
  "shadow",
  "master",
  "666666",
  "qwertyuiop",
  "123321",
  "mustang",
  "1234567890",
  "michael",
  "654321",
  "superman",
  "1qaz2wsx",
  "7777777",
  "121212",
  "000000",
  "qazwsx",
  "123qwe",
  "killer",
  "trustno1",
  "jordan",
  "jennifer",
  "zxcvbnm",
  "asdfgh",
  "hunter",
  "buster",
  "soccer",
  "harley",
  "batman",
  "andrew",
  "tigger",
  "sunshine",
  "iloveyou",
  "2000",
  "charlie",
  "robert",
  "thomas",
  "hockey",
  "ranger",
  "daniel",
  "starwars",
  "klaster",
  "112233",
  "george",
  "computer",
  "michelle",
  "jessica",
  "pepper",
  "1111",
  "zxcvbn",
  "555555",
  "11111111",
  "131313",
  "freedom",
  "777777",
  "pass",
  "maggie",
  "159753",
  "aaaaaa",
  "ginger",
  "princess",
  "joshua",
  "cheese",
  "amanda",
  "summer",
  "love",
  "ashley",
  "nicole",
  "chelsea",
  "biteme",
  "matthew",
  "access",
  "yankees",
  "987654321",
  "dallas",
  "austin",
  "thunder",
  "taylor",
  "matrix",
  "admin",
  "welcome",
  "login",
  "passw0rd",
  "password1",
  "qwerty123",
  "hello",
  "secret",
  "flower",
  "lovely",
  "whatever",
  "football1",
  "baseball1",
  "trustme",
  "solo",
  "starwars1",
  "princess1",
  "money",
  "orange",
  "banana",
  "apple",
  "cookie",
  "chocolate",
  "summer2024",
  "winter",
  "spring",
  "autumn",
  "dog",
  "cat",
  "family",
  "friends",
  "angel",
  "loveme",
  "google",
];

const commonPasswordRanks = new Map(
  commonPasswords.map(function rankPassword(password, index) {
    return [password, index + 1] as const;
  }),
);

const commonWords = new Set(
  [
    ...commonPasswords,
    "admin",
    "baby",
    "blue",
    "red",
    "green",
    "black",
    "white",
    "house",
    "music",
    "magic",
    "happy",
    "pretty",
    "super",
    "star",
    "sun",
    "moon",
    "tiger",
    "lion",
    "bear",
    "wolf",
    "eagle",
    "horse",
    "fish",
    "bird",
    "king",
    "queen",
    "prince",
    "lucky",
    "power",
    "dream",
    "heart",
    "sweet",
    "honey",
    "sugar",
    "candy",
    "angel",
    "devil",
    "ninja",
    "pirate",
    "dragon",
    "spider",
    "hello",
    "world",
    "game",
    "player",
    "secret",
    "letmein",
    "welcome",
    "test",
    "user",
    "guest",
    "root",
    "linux",
    "windows",
    "apple",
    "summer",
    "winter",
    "spring",
  ].filter(function isLongEnough(word) {
    return word.length >= 3 && /^[a-z]+$/.test(word);
  }),
);

const longestCommonWordLength = Math.max(
  ...Array.from(commonWords, function wordLength(word) {
    return word.length;
  }),
);

/** Patterns are searched for in this many leading characters, so pasting a long text stays fast. */
const patternSearchLength = 256;

const keyboardRows = [
  "qwertyuiop",
  "asdfghjkl",
  "zxcvbnm",
  "1234567890",
  "qwertzuiop",
  "azertyuiop",
  "1qaz2wsx3edc",
];

const leetSubstitutions: Readonly<Record<string, string>> = {
  "0": "o",
  "1": "i",
  "3": "e",
  "4": "a",
  "5": "s",
  "7": "t",
  "8": "b",
  "@": "a",
  $: "s",
  "!": "i",
};

interface PatternMatch {
  cost: number;
  end: number;
  start: number;
  warning: PasswordWarning;
}

function getCharacterPoolSize(password: string) {
  let size = 0;
  if (/[a-z]/.test(password)) size += 26;
  if (/[A-Z]/.test(password)) size += 26;
  if (/\d/.test(password)) size += 10;
  if (/[^a-zA-Z\d]/.test(password)) size += 33;
  return Math.max(size, 10);
}

function findRepeats(password: string, matches: PatternMatch[], baseCost: number) {
  for (const match of password.matchAll(/(.+?)\1{2,}|(.{2,})\2+/gu)) {
    const unit = match[1] ?? match[2] ?? "";
    const length = match[0].length;
    matches.push({
      start: match.index,
      end: match.index + length,
      cost: unit.length * baseCost + Math.log2(length / unit.length + 1),
      warning: "repeat",
    });
  }
}

function codeAt(text: string, index: number) {
  return text.codePointAt(index) ?? 0;
}

function findSequences(lower: string, matches: PatternMatch[]) {
  let start = 0;
  for (let index = 1; index <= lower.length; index += 1) {
    const step = index < lower.length ? codeAt(lower, index) - codeAt(lower, index - 1) : 0;
    const runStep = index - start >= 2 ? codeAt(lower, start + 1) - codeAt(lower, start) : step;
    if (Math.abs(step) === 1 && step === runStep) continue;
    if (index - start >= 3 && /^[a-z\d]+$/.test(lower.slice(start, index))) {
      matches.push({
        start,
        end: index,
        cost: Math.log2(26) + Math.log2(index - start) + 1,
        warning: "sequence",
      });
    }
    start = Math.abs(step) === 1 ? index - 1 : index;
  }
}

function findKeyboardRuns(lower: string, matches: PatternMatch[]) {
  for (const row of keyboardRows) {
    for (const line of [row, Array.from(row).toReversed().join("")]) {
      for (let length = line.length; length >= 4; length -= 1) {
        for (let offset = 0; offset + length <= line.length; offset += 1) {
          const run = line.slice(offset, offset + length);
          let index = lower.indexOf(run);
          while (index !== -1) {
            matches.push({
              start: index,
              end: index + length,
              cost: Math.log2(length) + 4,
              warning: "keyboard",
            });
            index = lower.indexOf(run, index + 1);
          }
        }
      }
    }
  }
}

function findWords(normalized: string, matches: PatternMatch[], password: string) {
  for (let start = 0; start < normalized.length; start += 1) {
    for (
      let end = Math.min(normalized.length, start + longestCommonWordLength);
      end - start >= 3;
      end -= 1
    ) {
      const candidate = normalized.slice(start, end);
      if (!commonWords.has(candidate)) continue;
      const hasCapitals = /[A-Z]/.test(password.slice(start, end));
      const rank = commonPasswordRanks.get(candidate) ?? commonWords.size;
      matches.push({
        start,
        end,
        cost:
          Math.log2(rank + 1) +
          (hasCapitals ? 1 : 0) +
          (candidate === password.slice(start, end) ? 0 : 1),
        warning: "dictionaryWord",
      });
      break;
    }
  }
}

function findYears(password: string, matches: PatternMatch[]) {
  for (const match of password.matchAll(/(?:19|20)\d\d/g)) {
    matches.push({
      start: match.index,
      end: match.index + 4,
      cost: Math.log2(150),
      warning: "year",
    });
  }
}

function normalizeLeet(lower: string) {
  return Array.from(lower)
    .map(function substitute(character) {
      return leetSubstitutions[character] ?? character;
    })
    .join("");
}

/**
 * Estimates how hard a password is to guess, in the spirit of zxcvbn: common passwords,
 * dictionary words (also with leetspeak), keyboard runs, sequences, repeats, and years count
 * for far fewer bits than random characters.
 */
export function analyzePassword(password: string): PasswordAnalysis {
  if (!password) return { entropy: 0, level: 0, warnings: [] };
  const characters = Array.from(password);
  const lower = password.toLowerCase();
  const normalized = normalizeLeet(lower);
  const warnings = new Set<PasswordWarning>();
  const commonRank = commonPasswordRanks.get(lower) ?? commonPasswordRanks.get(normalized);
  if (commonRank !== undefined) {
    const entropy = Math.log2(commonRank + 1) + (lower === password ? 0 : 1);
    return { entropy, level: 0, warnings: ["common"] };
  }

  const baseCost = Math.log2(getCharacterPoolSize(password));
  const matches: PatternMatch[] = [];
  if (characters.length === password.length) {
    const searched = password.slice(0, patternSearchLength);
    const searchedLower = lower.slice(0, patternSearchLength);
    findRepeats(searched, matches, baseCost);
    findSequences(searchedLower, matches);
    findKeyboardRuns(searchedLower, matches);
    findWords(normalized.slice(0, patternSearchLength), matches, searched);
    findYears(searched, matches);
  }

  const covered = Array.from({ length: password.length }, function startUncovered() {
    return false;
  });
  let entropy = 0;
  const bySavings = matches.toSorted(function compareSavings(first, second) {
    return (
      second.end -
      second.start -
      second.cost / baseCost -
      (first.end - first.start - first.cost / baseCost)
    );
  });
  for (const match of bySavings) {
    if (match.cost >= (match.end - match.start) * baseCost) continue;
    if (covered.slice(match.start, match.end).some(Boolean)) continue;
    covered.fill(true, match.start, match.end);
    entropy += match.cost;
    warnings.add(match.warning);
  }
  entropy +=
    covered.filter(function isUncovered(isCovered) {
      return !isCovered;
    }).length * baseCost;

  if (characters.length < 12) warnings.add("short");
  const classCount = [/[a-z]/, /[A-Z]/, /\d/, /[^a-zA-Z\d]/].filter(function hasClass(pattern) {
    return pattern.test(password);
  }).length;
  if (classCount === 1 && characters.length < 16) warnings.add("singleClass");
  return { entropy, level: getStrengthLevel(entropy), warnings: [...warnings] };
}
