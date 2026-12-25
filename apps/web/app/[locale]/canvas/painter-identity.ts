import { readStoredValue, writeStoredValue } from "../../../lib/browser-storage";
import { isRecord } from "../../../lib/values";

const adjectives = [
  "Brave",
  "Breezy",
  "Clever",
  "Cosmic",
  "Curious",
  "Dizzy",
  "Gentle",
  "Jolly",
  "Lucky",
  "Mellow",
  "Nimble",
  "Quiet",
  "Sleepy",
  "Sunny",
  "Swift",
  "Witty",
];
const animals = [
  "Badger",
  "Capybara",
  "Finch",
  "Fox",
  "Gecko",
  "Heron",
  "Koala",
  "Lynx",
  "Moth",
  "Narwhal",
  "Otter",
  "Owl",
  "Panda",
  "Seal",
  "Toucan",
  "Wren",
];
const colors = [
  "#d6336c",
  "#c92a2a",
  "#c2410c",
  "#8d6200",
  "#2b8a3e",
  "#087f5b",
  "#0b7285",
  "#1864ab",
  "#3b5bdb",
  "#7048e8",
  "#9c36b5",
  "#5c4033",
];
const storageKey = "canvas-painter";

type PainterSeed = Readonly<Record<"adjective" | "animal" | "color", number>>;

export interface PainterIdentity {
  readonly color: string;
  readonly name: string;
  readonly seed: PainterSeed;
}

export function parsePainterIdentity(value: unknown): PainterIdentity | undefined {
  if (!isRecord(value)) return undefined;
  const { adjective, animal, color } = value;
  if (typeof adjective !== "number" || typeof animal !== "number" || typeof color !== "number") {
    return undefined;
  }
  const adjectiveName = adjectives[adjective];
  const animalName = animals[animal];
  const colorValue = colors[color];
  if (adjectiveName === undefined || animalName === undefined || colorValue === undefined) {
    return undefined;
  }
  return {
    color: colorValue,
    name: `${adjectiveName} ${animalName}`,
    seed: { adjective, animal, color },
  };
}

function createPainterIdentity(): PainterIdentity {
  const [adjective = 0, animal = 0, color = 0] = crypto.getRandomValues(new Uint32Array(3));
  const identity = parsePainterIdentity({
    adjective: adjective % adjectives.length,
    animal: animal % animals.length,
    color: color % colors.length,
  });
  if (!identity) throw new RangeError("Painter identity is out of range");
  return identity;
}

function readSavedIdentity(): PainterIdentity | undefined {
  try {
    return parsePainterIdentity(JSON.parse(readStoredValue(storageKey) ?? "null"));
  } catch {
    return undefined;
  }
}

export function loadPainterIdentity(): PainterIdentity {
  const savedIdentity = readSavedIdentity();
  if (savedIdentity) return savedIdentity;
  const identity = createPainterIdentity();
  writeStoredValue(storageKey, JSON.stringify(identity.seed));
  return identity;
}
