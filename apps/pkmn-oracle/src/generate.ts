import type { Battle as ShowdownBattle, Pokemon, Side } from "pokemon-showdown";
import type { EffectState } from "pokemon-showdown/dist/sim/pokemon.js";
import type { PokemonSet as ShowdownSet } from "pokemon-showdown/dist/sim/teams.js";

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import showdown from "pokemon-showdown";
import { z } from "zod";

const { Battle, Dex, Pokemon: ShowdownPokemon, toID } = showdown;

type StatName = "hp" | "atk" | "def" | "spa" | "spd" | "spe";
type StatTable = Record<StatName, number>;
type Choice =
  | { move: number }
  | { terastallize: number }
  | { moveAt: [number, number] }
  | { terastallizeAt: [number, number] }
  | { switch: number }
  | "shift"
  | "pass";
type GameType = "singles" | "doubles" | "triples" | "freeforall";

const statTable = z.object({
  hp: z.number(),
  atk: z.number(),
  def: z.number(),
  spa: z.number(),
  spd: z.number(),
  spe: z.number(),
});
const named = z.object({ name: z.string() });
const modifierSchema = z.object({
  move: z.string(),
  modifier: z.tuple([z.number(), z.number()]),
  grounded: z.enum(["user", "target"]),
});
const moveSchema = z.looseObject({
  name: z.string(),
  type: z.string().nullable(),
  basePower: z.number().optional(),
  target: z.string().optional(),
  priority: z.number().optional(),
  flags: z.record(z.string(), z.number()).optional(),
  stallingMove: z.boolean().optional(),
  guard: z.boolean().optional(),
  failsUnlessTargetAttacks: z.boolean().optional(),
  failsAgainstType: z.string().optional(),
  itemEffect: z.string().optional(),
  selfSwitch: z.union([z.string(), z.boolean()]).optional(),
  clearUserVolatiles: z.array(z.string()).optional(),
  calls: z.string().optional(),
  weather: z.string().optional(),
  terrain: z.string().optional(),
  pseudoWeather: z.string().optional(),
  sideCondition: z.string().optional(),
  chargeBoosts: z.unknown().optional(),
  chargeSkippedIn: z.unknown().optional(),
  semiInvulnerable: z.unknown().optional(),
  clearSideConditions: z.unknown().optional(),
  clearTerrain: z.unknown().optional(),
});
const sampleSchema = z.object({
  types: z.array(named),
  terrains: z.array(named.extend({ moveBasePowerModifiers: z.array(modifierSchema).optional() })),
  natures: z.array(named),
  species: z.array(named.extend({ types: z.array(z.string()), baseStats: statTable })),
  moves: z.array(moveSchema),
  abilities: z.array(named),
  items: z.array(named),
});
type SampleDex = z.infer<typeof sampleSchema>;
type SampleMove = z.infer<typeof moveSchema>;
type TerrainMoveModifier = z.infer<typeof modifierSchema>;
interface PokemonSet {
  name: string;
  species: string;
  item: string | null;
  ability: string | null;
  moves: string[];
  nature: string;
  evs: StatTable;
  ivs: StatTable;
  level: number;
  teraType: string;
}

interface Timed {
  name: string;
  duration: number | null;
}

interface PokemonSnapshot {
  hp: number;
  status: string | null;
  item: string | null;
  pp: number[];
}

interface PositionSnapshot {
  boosts: number[];
  substitute: number | null;
  confused: boolean;
  terastallized: boolean;
}

interface SideSnapshot {
  active: number[];
  team: PokemonSnapshot[];
  positions: PositionSnapshot[];
  conditions: (Timed & { layers: number })[];
}

interface Snapshot {
  turn: number;
  weather: Timed | null;
  terrain: Timed | null;
  pseudoWeathers: Timed[];
  winner: string | null;
  sides: SideSnapshot[];
}

interface RecordedBattle {
  gameType: GameType;
  seed: string;
  teams: PokemonSet[][];
  stats: StatTable[][];
  start: Snapshot;
  steps: { choices: Choice[][]; after: Snapshot }[];
  stopped: "finished" | "speed_tie" | "step_limit";
}

const TEAM_SIZE: Record<GameType, number> = { singles: 3, doubles: 4, triples: 5, freeforall: 3 };
const FORMATS: Record<GameType, string> = {
  singles: "gen9customgame",
  doubles: "gen9doublescustomgame",
  triples: "gen9doublescustomgame",
  freeforall: "gen9customgame",
};
const AIMED_TARGETS = new Set([
  "normal",
  "any",
  "adjacentFoe",
  "adjacentAlly",
  "adjacentAllyOrSelf",
]);
const STEP_LIMIT = 300;
const STAT_NAMES: readonly StatName[] = ["hp", "atk", "def", "spa", "spd", "spe"];
const BOOST_NAMES = ["atk", "def", "spa", "spd", "spe", "accuracy", "evasion"] as const;
const SAMPLE = new URL("../../../crates/pkmn/data/sample.json", import.meta.url);
const FIXTURES = new URL("../../../crates/pkmn/tests/fixtures/", import.meta.url);

const WEATHERS: Record<string, string> = {
  Rain: "raindance",
  Sun: "sunnyday",
  Sandstorm: "sandstorm",
  Snow: "snowscape",
};
const TERRAINS: Record<string, string> = {
  "Charged Field": "electricterrain",
  Overgrowth: "grassyterrain",
  "Mist Field": "mistyterrain",
  "Mind Field": "psychicterrain",
};
const PSEUDO_WEATHERS: Record<string, string> = {
  "Twisted Room": "trickroom",
};
const SIDE_CONDITIONS: Record<string, string> = {
  "Jagged Stones": "stealthrock",
  Caltrops: "spikes",
  "Mirror Wall": "reflect",
  "Prism Veil": "lightscreen",
  Barbs: "toxicspikes",
  "Silk Snare": "stickyweb",
  Rampart: "wideguard",
};
const TERRAIN_MOVES: Record<string, Record<string, { as: string; expect: TerrainMoveModifier }>> = {
  Overgrowth: {
    Tremor: {
      as: "earthquake",
      expect: { move: "Tremor", modifier: [1, 2], grounded: "target" },
    },
  },
};
const ABILITIES: Record<string, string> = {
  "Kindling Heart": "Blaze",
  "Undertow Heart": "Torrent",
  Featherfall: "Levitate",
  Stormcatcher: "Volt Absorb",
  Menace: "Intimidate",
  Cloudburst: "Drizzle",
  "Dust Devil": "Sand Stream",
  "Static Coat": "Static",
  "Barbed Hide": "Rough Skin",
  Purebred: "Adaptability",
  "Hard Shell": "Solid Rock",
  Grit: "Guts",
  Overdrive: "Speed Boost",
  "Rain Runner": "Swift Swim",
  Steadfast: "Sturdy",
  "Loose Limbs": "Limber",
  "Live Wire": "Electric Surge",
  Mischief: "Prankster",
};
const ITEMS: Record<string, string> = {
  "Moss Pouch": "Leftovers",
  "Glass Charm": "Life Orb",
  "Power Band": "Choice Band",
  "Focus Lens": "Choice Specs",
  "Sprint Shoes": "Choice Scarf",
  "Ember Charm": "Charcoal",
  "Weak Spot Lens": "Expert Belt",
  "Juice Berry": "Sitrus Berry",
  "Remedy Berry": "Lum Berry",
  "Lifeline Ribbon": "Focus Sash",
  "Bastion Vest": "Assault Vest",
  "Spike Guard": "Rocky Helmet",
};

interface Borrowed {
  from: string;
  callbacks: string[];
  expect?: Record<string, unknown>;
  omit?: string[];
}
const BORROWED: Record<string, Borrowed> = {
  "Brace Wall": { from: "protect", callbacks: ["onPrepareHit", "onHit"] },
  "Stand-In": { from: "substitute", callbacks: ["onTryHit", "onHit"] },
  Sunlance: { from: "solarbeam", callbacks: ["onTryMove"], expect: { chargeSkippedIn: ["Sun"] } },
  "Sky Plunge": {
    from: "fly",
    callbacks: ["onTryMove", "condition"],
    expect: { semiInvulnerable: true },
  },
  "Shell Charge": {
    from: "skullbash",
    callbacks: ["onTryMove"],
    expect: { chargeBoosts: { def: 1 } },
  },
  "Spin Clear": {
    from: "rapidspin",
    callbacks: ["onAfterHit", "onAfterSubDamage"],
    expect: {
      clearSideConditions: { user: ["Jagged Stones", "Caltrops", "Barbs", "Silk Snare"] },
      clearUserVolatiles: ["leechseed"],
    },
  },
  "Chime Roulette": { from: "metronome", callbacks: ["onHit"], expect: { calls: "random" } },
  "Dream Chatter": {
    from: "sleeptalk",
    callbacks: ["onTry", "onHit"],
    expect: { calls: "ownMove", sleepUsable: true },
  },
  "Echo Step": { from: "copycat", callbacks: ["onHit"], expect: { calls: "lastMove" } },
  "Seal Move": { from: "disable", callbacks: ["onTryHit"], expect: { volatileStatus: "disable" } },
  "Swipe Away": {
    from: "knockoff",
    callbacks: ["onBasePower", "onAfterHit"],
    expect: { itemEffect: "knockOff" },
  },
  Sleight: { from: "trick", callbacks: ["onTryImmunity", "onHit"], expect: { itemEffect: "swap" } },
  Relay: {
    from: "batonpass",
    callbacks: ["onHit", "self"],
    expect: { selfSwitch: "copyvolatile" },
  },
  "Drain Seed": {
    from: "leechseed",
    callbacks: ["onTryImmunity"],
    expect: { failsAgainstType: "Grass", volatileStatus: "leechseed" },
  },
  "Ambush Strike": {
    from: "suckerpunch",
    callbacks: ["onTry"],
    expect: { failsUnlessTargetAttacks: true },
  },
  "Lure Call": { from: "followme", callbacks: ["onTry"], expect: { volatileStatus: "followme" } },
  "Cheer On": {
    from: "helpinghand",
    callbacks: ["onTryHit"],
    expect: { volatileStatus: "helpinghand" },
  },
  "Rampart Wall": {
    from: "wideguard",
    callbacks: ["onTry", "onHitSide"],
    expect: { guard: true, sideCondition: "Rampart" },
  },
  "Clear Gust": {
    from: "defog",
    callbacks: ["onHit"],
    expect: {
      boosts: { evasion: -1 },
      clearSideConditions: {
        user: ["Jagged Stones", "Caltrops", "Barbs", "Silk Snare"],
        target: ["Jagged Stones", "Caltrops", "Barbs", "Silk Snare", "Mirror Wall", "Prism Veil"],
      },
      clearTerrain: true,
      substituteBlocksBoosts: true,
    },
    omit: ["boosts"],
  },
};
const PKMN_ONLY_FIELDS = [
  "chargeBoosts",
  "chargeSkippedIn",
  "semiInvulnerable",
  "clearSideConditions",
  "clearTerrain",
  "substituteBlocksBoosts",
  "calls",
  "guard",
  "failsUnlessTargetAttacks",
  "failsAgainstType",
  "clearUserVolatiles",
  "itemEffect",
];
const CHARGING_FIELDS = ["chargeBoosts", "chargeSkippedIn", "semiInvulnerable"];

const ID_PREFIXES: Record<string, string> = { Sunlance: "Solarb " };

function injectedName(name: string): string {
  return `${ID_PREFIXES[name] ?? ""}${name} pkmn`;
}

function lookup(table: Record<string, string>, key: string, kind: string): string {
  const value = table[key];
  if (value === undefined) throw new Error(`No Showdown equivalent for ${kind} ${key}`);
  return value;
}

function reverse(table: Record<string, string>): Map<string, string> {
  return new Map(Object.entries(table).map(([ours, theirs]) => [toID(theirs), ours]));
}

const OUR_WEATHERS = reverse(WEATHERS);
const OUR_TERRAINS = reverse(TERRAINS);
const OUR_PSEUDO_WEATHERS = reverse(PSEUDO_WEATHERS);
const OUR_SIDE_CONDITIONS = reverse(SIDE_CONDITIONS);
const OUR_ITEMS = reverse(ITEMS);

function createRandom(seed: number): (bound: number) => number {
  let state = seed >>> 0;
  return function next(bound: number): number {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed);
    return Math.floor((((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32) * bound);
  };
}

function pick<T>(random: (bound: number) => number, items: readonly T[]): T {
  const item = items[random(items.length)];
  if (item === undefined) throw new Error("Cannot pick from an empty list");
  return item;
}

function toShowdownMove(move: SampleMove, num: number): Record<string, unknown> {
  const borrowed = BORROWED[move.name];
  const charging = CHARGING_FIELDS.some((field) => move[field] !== undefined);
  const clearing = move.clearSideConditions !== undefined || move.clearTerrain !== undefined;
  const calling = move.calls !== undefined;
  if (
    (charging ||
      clearing ||
      calling ||
      move.stallingMove !== undefined ||
      move.guard !== undefined ||
      move.failsUnlessTargetAttacks !== undefined ||
      move.failsAgainstType !== undefined ||
      move.clearUserVolatiles !== undefined ||
      move.itemEffect !== undefined ||
      move.selfSwitch === "copyvolatile") &&
    borrowed === undefined
  ) {
    throw new Error(`${move.name} needs Showdown callbacks; add it to BORROWED`);
  }
  for (const [field, value] of Object.entries(borrowed?.expect ?? {})) {
    if (!isDeepStrictEqual(move[field], value)) {
      throw new Error(`${move.name}'s ${field} no longer matches ${borrowed?.from}`);
    }
  }
  const omitted = new Set([...PKMN_ONLY_FIELDS, ...(borrowed?.omit ?? [])]);
  const injected: Record<string, unknown> = {
    ...Object.fromEntries(Object.entries(move).filter(([field]) => !omitted.has(field))),
    name: injectedName(move.name),
    num,
    type: move.type ?? "???",
    ...(calling ? { callsMove: true } : {}),
    basePower: move.basePower ?? 0,
    target: move.target ?? "normal",
    priority: move.priority ?? 0,
    flags: move.flags ?? {},
  };
  if (move.weather !== undefined) injected["weather"] = lookup(WEATHERS, move.weather, "weather");
  if (move.terrain !== undefined) injected["terrain"] = lookup(TERRAINS, move.terrain, "terrain");
  if (move.pseudoWeather !== undefined) {
    injected["pseudoWeather"] = lookup(PSEUDO_WEATHERS, move.pseudoWeather, "pseudo-weather");
  }
  if (move.sideCondition !== undefined) {
    injected["sideCondition"] = lookup(SIDE_CONDITIONS, move.sideCondition, "side condition");
  }
  if (borrowed !== undefined) {
    const source = Dex.data.Moves[borrowed.from];
    if (source === undefined) throw new Error(`Showdown has no move ${borrowed.from}`);
    for (const callback of borrowed.callbacks) {
      const handler: unknown = Reflect.get(source, callback);
      if (handler === undefined) {
        throw new Error(`Showdown's ${borrowed.from} has no ${callback}`);
      }
      injected[callback] = handler;
    }
  }
  return injected;
}

function injectSample(sample: SampleDex): void {
  const pokedex: Record<string, unknown> = {};
  for (const [index, species] of sample.species.entries()) {
    pokedex[toID(injectedName(species.name))] = {
      name: injectedName(species.name),
      types: species.types,
      baseStats: species.baseStats,
      num: 20_000 + index,
      gender: "N",
      abilities: { 0: "No Ability" },
      heightm: 1,
      weightkg: 10,
      eggGroups: ["Undiscovered"],
    };
  }
  const moves: Record<string, unknown> = {};
  for (const [index, move] of sample.moves.entries()) {
    moves[toID(injectedName(move.name))] = toShowdownMove(move, 20_000 + index);
  }
  for (const [id, move] of Object.entries(Dex.data.Moves)) {
    if ("metronome" in move.flags) {
      const { metronome: _, ...flags } = move.flags;
      Dex.data.Moves[id] = { ...move, flags };
    }
  }
  Object.assign(Dex.data.Pokedex, pokedex);
  Object.assign(Dex.data.Moves, moves);
  for (const terrain of sample.terrains) aliasTerrainMoves(terrain);
  const semiInvulnerable = sample.moves
    .filter((move) => move.semiInvulnerable === true)
    .map((move) => toID(injectedName(move.name)));
  const { isSemiInvulnerable } = ShowdownPokemon.prototype as {
    isSemiInvulnerable: (this: Pokemon) => EffectState;
  };
  ShowdownPokemon.prototype.isSemiInvulnerable = function isInjectedSemiInvulnerable(
    this: Pokemon,
  ) {
    const injected = semiInvulnerable.find((id) => id in this.volatiles);
    return (
      (injected === undefined ? undefined : this.volatiles[injected]) ??
      isSemiInvulnerable.call(this)
    );
  };
}

function aliasTerrainMoves(terrain: SampleDex["terrains"][number]): void {
  const entries = terrain.moveBasePowerModifiers ?? [];
  if (entries.length === 0) return;
  const aliases = new Map<string, string>();
  for (const entry of entries) {
    const known = TERRAIN_MOVES[terrain.name]?.[entry.move];
    if (known === undefined || !isDeepStrictEqual(entry, known.expect)) {
      throw new Error(`${terrain.name}'s ${entry.move} modifier has no Showdown equivalent`);
    }
    aliases.set(toID(injectedName(entry.move)), known.as);
  }
  const showdownTerrain = Dex.data.Moves[lookup(TERRAINS, terrain.name, "terrain")];
  const condition = showdownTerrain?.condition;
  const onBasePower = condition?.onBasePower;
  if (condition === undefined || onBasePower === undefined) {
    throw new Error(`Showdown's ${terrain.name} has no onBasePower`);
  }
  condition.onBasePower = function aliasedOnBasePower(basePower, attacker, defender, move) {
    const alias = aliases.get(move.id);
    return onBasePower.call(
      this,
      basePower,
      attacker,
      defender,
      alias === undefined ? move : { ...move, id: toID(alias) },
    );
  };
}

function randomSet(random: (bound: number) => number, sample: SampleDex, slot: number): PokemonSet {
  const moves: string[] = [];
  while (moves.length < 4) {
    const name = pick(random, sample.moves).name;
    if (!moves.includes(name)) moves.push(name);
  }
  const evs: StatTable = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };
  for (let budget = 127; budget > 0; budget--) {
    const stat = pick(random, STAT_NAMES);
    if (evs[stat] < 252) evs[stat] += 4;
  }
  const ivs = statTable.parse(Object.fromEntries(STAT_NAMES.map((stat) => [stat, random(32)])));
  return {
    name: `slot${slot}`,
    species: pick(random, sample.species).name,
    item: random(4) === 0 ? null : pick(random, sample.items).name,
    ability: random(4) === 0 ? null : pick(random, sample.abilities).name,
    moves,
    nature: pick(random, sample.natures).name,
    evs,
    ivs,
    level: 50 + random(51),
    teraType: random(8) === 0 ? "Stellar" : pick(random, sample.types).name,
  };
}

function toShowdownSet(set: PokemonSet): ShowdownSet {
  return {
    ...set,
    species: injectedName(set.species),
    moves: set.moves.map(injectedName),
    gender: "N",
    ability: set.ability === null ? "No Ability" : lookup(ABILITIES, set.ability, "ability"),
    item: set.item === null ? "" : lookup(ITEMS, set.item, "item"),
  };
}

function slotOf(pokemon: Pokemon): number {
  return Number(pokemon.name.slice("slot".length));
}

function bySlot(side: Side): Pokemon[] {
  return side.pokemon.toSorted((left, right) => slotOf(left) - slotOf(right));
}

function sampleName(names: Map<string, string>, id: string): string {
  const name = names.get(id);
  if (name === undefined) throw new Error(`Showdown set up ${id}, which has no sample name`);
  return name;
}

function timed(names: Map<string, string>, id: string, duration: unknown): Timed | null {
  if (id === "") return null;
  return { name: sampleName(names, id), duration: typeof duration === "number" ? duration : null };
}

function snapshotPosition(active: Pokemon): PositionSnapshot {
  const substitute = active.volatiles["substitute"];
  return {
    boosts: BOOST_NAMES.map((name) => active.boosts[name]),
    substitute: typeof substitute?.["hp"] === "number" ? substitute["hp"] : null,
    confused: "confusion" in active.volatiles,
    terastallized: active.terastallized !== undefined,
  };
}

function snapshotSide(side: Side): SideSnapshot {
  const actives = side.active;
  const conditions = Object.entries(side.sideConditions).map(([id, state]) => {
    const effect = state as { duration?: number; layers?: number };
    return {
      name: sampleName(OUR_SIDE_CONDITIONS, id),
      duration: effect.duration ?? null,
      layers: effect.layers ?? 1,
    };
  });
  return {
    active: actives.map(slotOf),
    team: bySlot(side).map((pokemon) => ({
      hp: pokemon.hp,
      status: pokemon.status === "" || pokemon.hp === 0 ? null : pokemon.status,
      item: pokemon.item === "" ? null : (OUR_ITEMS.get(pokemon.item) ?? null),
      pp: pokemon.baseMoveSlots.map((slot) => slot.pp),
    })),
    positions: actives.map(snapshotPosition),
    conditions: conditions.toSorted((left, right) => left.name.localeCompare(right.name)),
  };
}

function snapshot(battle: ShowdownBattle): Snapshot {
  const { field } = battle;
  let winner: Snapshot["winner"] = null;
  const name = battle.winner ?? "";
  if (battle.ended) winner = name === "" ? "tie" : name;
  return {
    turn: battle.turn,
    weather: timed(OUR_WEATHERS, field.weather, field.weatherState.duration),
    terrain: timed(OUR_TERRAINS, field.terrain, field.terrainState.duration),
    pseudoWeathers: Object.entries(field.pseudoWeather)
      .map(([id, state]) => ({
        name: sampleName(OUR_PSEUDO_WEATHERS, id),
        duration: (state as { duration?: number }).duration ?? null,
      }))
      .toSorted((left, right) => left.name.localeCompare(right.name)),
    winner,
    sides: battle.sides.map(snapshotSide),
  };
}

interface SideChoices {
  ours: Choice[];
  theirs: string | null;
}

function chooseForSide(side: Side, random: (bound: number) => number): SideChoices {
  const request = side.activeRequest;
  const count = side.active.length;
  if (request === null || request.wait === true) {
    return { ours: Array.from({ length: count }, () => "pass"), theirs: null };
  }
  if (request.teamPreview === true) throw new Error("Team preview should be resolved already");
  const taken = new Set<number>();
  const bench = () =>
    side.pokemon
      .map((pokemon, position) => ({ pokemon, position }))
      .filter(
        ({ pokemon, position }) => !pokemon.fainted && !pokemon.isActive && !taken.has(position),
      );
  const ours: Choice[] = [];
  const theirs: string[] = [];
  const pass = () => {
    ours.push("pass");
    theirs.push("pass");
  };
  const switchTo = ({ pokemon, position }: ReturnType<typeof bench>[number]) => {
    taken.add(position);
    ours.push({ switch: slotOf(pokemon) });
    theirs.push(`switch ${position + 1}`);
  };
  let terastallizing = false;
  for (let index = 0; index < count; index++) {
    if (request.forceSwitch !== undefined) {
      const options = bench();
      if (request.forceSwitch[index] === true && options.length > 0)
        switchTo(pick(random, options));
      else pass();
      continue;
    }
    const active = request.active[index];
    const user = side.active[index];
    if (active === undefined || user === undefined || user.fainted) {
      pass();
      continue;
    }
    const switches = active.trapped === true ? [] : bench();
    const slotOfMove = (id: string) =>
      Math.max(
        0,
        user.baseMoveSlots.findIndex((slot) => slot.id === id),
      );
    const moves = active.moves
      .map((move, moveIndex) => ({ move, moveIndex }))
      .filter(({ move }) => move.disabled !== true && typeof move.disabled !== "string");
    if (switches.length > 0 && (moves.length === 0 || random(10) === 0)) {
      switchTo(pick(random, switches));
      continue;
    }
    if (side.battle.gameType === "triples" && index !== 1 && random(12) === 0) {
      ours.push("shift");
      theirs.push("shift");
      continue;
    }
    const { move, moveIndex } = pick(random, moves);
    const terastallize: boolean =
      !terastallizing && active.canTerastallize !== undefined && random(6) === 0;
    terastallizing ||= terastallize;
    const slot = slotOfMove(move.id);
    const perHalf = side.battle.activePerHalf;
    const aimed =
      perHalf > 1 && AIMED_TARGETS.has(move.target ?? "") && (count > 1 || random(4) !== 0);
    const tera = terastallize ? " terastallize" : "";
    if (!aimed) {
      ours.push(terastallize ? { terastallize: slot } : { move: slot });
      theirs.push(`move ${moveIndex + 1}${tera}`);
      continue;
    }
    const locations = [
      ...Array.from({ length: perHalf }, (_, foe) => foe + 1),
      ...Array.from({ length: perHalf }, (_, ally) => -(ally + 1)),
    ].filter(
      (location) =>
        side.battle.validTargetLoc(location, user, move.target ?? "normal") &&
        (user.getAtLoc(location) as Pokemon | undefined) !== undefined,
    );
    const location = pick(random, locations);
    ours.push(terastallize ? { terastallizeAt: [slot, location] } : { moveAt: [slot, location] });
    theirs.push(`move ${moveIndex + 1} ${location}${tera}`);
  }
  return { ours, theirs: theirs.join(", ") };
}

function watchSpeedTies(battle: ShowdownBattle): () => boolean {
  let seen = false;
  type Sorting = "residual" | "modifyDamage" | "disableMove" | "eachEvent" | "runSwitch" | "queue";
  let next: Sorting | null = null;
  let sorting: Sorting | null = null;
  const fieldEvent = battle.fieldEvent.bind(battle);
  battle.fieldEvent = (eventid, targets) => {
    if (eventid === "Residual") next = "residual";
    fieldEvent(eventid, targets);
  };
  const eachEvent = battle.eachEvent.bind(battle);
  battle.eachEvent = (...args: Parameters<typeof eachEvent>) => {
    next = "eachEvent";
    eachEvent(...args);
  };
  const sortQueue = battle.queue.sort.bind(battle.queue);
  battle.queue.sort = () => {
    next = "queue";
    return sortQueue();
  };
  const runSwitch = battle.actions.runSwitch.bind(battle.actions);
  battle.actions.runSwitch = (pokemon) => {
    next = "runSwitch";
    return runSwitch(pokemon);
  };
  const runEvent = battle.runEvent.bind(battle);
  battle.runEvent = function watchedRunEvent(...args: Parameters<typeof runEvent>): unknown {
    if (args[0] === "ModifyDamage") next = "modifyDamage";
    if (args[0] === "DisableMove") next = "disableMove";
    const result: unknown = runEvent(...args);
    if (next === "modifyDamage" || next === "disableMove") next = null;
    return result;
  };
  const speedSort = battle.speedSort.bind(battle);
  battle.speedSort = (list, comparator) => {
    sorting = next;
    next = null;
    speedSort(list, comparator);
    sorting = null;
  };
  const shuffle = battle.prng.shuffle.bind(battle.prng);
  battle.prng.shuffle = (items, start = 0, end = items.length) => {
    const holders = items.slice(start, end).map(function getHolder(handler: unknown) {
      return handler !== null && typeof handler === "object" && "effectHolder" in handler
        ? handler.effectHolder
        : undefined;
    });
    const expected =
      sorting === "residual" ||
      (sorting === "modifyDamage" &&
        holders.every(
          (holder) =>
            typeof holder === "object" &&
            holder !== null &&
            "sideConditions" in holder &&
            holder.sideConditions !== undefined,
        )) ||
      (sorting === "disableMove" && new Set(holders).size === 1) ||
      sorting === "eachEvent" ||
      sorting === "runSwitch" ||
      sorting === "queue";
    if (!expected) seen = true;
    shuffle(items, start, end);
  };
  return () => seen;
}

function hexSeed(index: number): string {
  const random = createRandom(index * 7919 + 17);
  return Array.from({ length: 4 }, () => random(0x1_0000).toString(16).padStart(4, "0")).join("");
}

function withGameType<T extends object>(format: T, gameType: GameType): T {
  const copy = Object.assign({}, format, {
    gameType,
    playerCount: gameType === "freeforall" ? 4 : 2,
  });
  const prototype: unknown = Object.getPrototypeOf(format);
  if (prototype === null || typeof prototype === "object") Object.setPrototypeOf(copy, prototype);
  return copy;
}

function playerId(index: number) {
  const id = (["p1", "p2", "p3", "p4"] as const)[index];
  if (!id) throw new RangeError("Invalid player");
  return id;
}
function recordBattle(index: number, sample: SampleDex, gameType: GameType): RecordedBattle | null {
  const random = createRandom(index);
  const teamSize = TEAM_SIZE[gameType];
  const players = gameType === "freeforall" ? 4 : 2;
  const teams = Array.from({ length: players }, () =>
    Array.from({ length: teamSize }, (_, slot) => randomSet(random, sample, slot)),
  );
  const seed = hexSeed(index);
  const format = Dex.formats.get(FORMATS[gameType], true);
  const battle = new Battle({
    formatid: format.id,
    format:
      gameType === "triples" || gameType === "freeforall" ? withGameType(format, gameType) : format,
    seed: `gen5,${seed}`,
  });
  const speedTieSeen = watchSpeedTies(battle);
  for (const [player, team] of teams.entries()) {
    battle.setPlayer(playerId(player), {
      name: `p${player + 1}`,
      team: team.map(toShowdownSet),
    });
  }
  const order = `team ${Array.from({ length: teamSize }, (_, slot) => slot + 1).join("")}`;
  battle.makeChoices(...teams.map(() => order));
  const stats = battle.sides.map((side) =>
    bySlot(side).map(({ storedStats, maxhp }) => ({
      hp: maxhp,
      atk: storedStats.atk,
      def: storedStats.def,
      spa: storedStats.spa,
      spd: storedStats.spd,
      spe: storedStats.spe,
    })),
  );
  const recorded: RecordedBattle = {
    gameType,
    seed,
    teams,
    stats,
    start: snapshot(battle),
    steps: [],
    stopped: "finished",
  };
  if (speedTieSeen()) return null;
  while (!battle.ended) {
    if (recorded.steps.length >= STEP_LIMIT) return { ...recorded, stopped: "step_limit" };
    const choices = battle.sides.map((side) => chooseForSide(side, random));
    for (const [sideIndex, choice] of choices.entries()) {
      if (choice.theirs !== null) battle.choose(playerId(sideIndex), choice.theirs);
    }
    if (speedTieSeen()) return { ...recorded, stopped: "speed_tie" };
    recorded.steps.push({ choices: choices.map(({ ours }) => ours), after: snapshot(battle) });
  }
  return recorded;
}

function main(): void {
  const options = process.argv.slice(2);
  const gameType: GameType = options.includes("--free-for-all")
    ? "freeforall"
    : options.includes("--triples")
      ? "triples"
      : options.includes("--doubles")
        ? "doubles"
        : "singles";
  const battles = Number(options.find((option) => !option.startsWith("--")) ?? 2000);
  const sample = sampleSchema.parse(JSON.parse(readFileSync(SAMPLE, "utf8")));
  injectSample(sample);
  const recorded = Array.from({ length: battles }, (_, index) =>
    recordBattle(index, sample, gameType),
  ).filter((battle) => battle !== null);
  mkdirSync(FIXTURES, { recursive: true });
  writeFileSync(
    new URL(
      gameType === "singles"
        ? "showdown.json"
        : `showdown-${gameType === "freeforall" ? "free-for-all" : gameType}.json`,
      FIXTURES,
    ),
    `${JSON.stringify({ generator: "pokemon-showdown@0.11.11", battles: recorded })}\n`,
  );
  const steps = recorded.reduce((total, battle) => total + battle.steps.length, 0);
  const tied = recorded.filter((battle) => battle.stopped === "speed_tie").length;
  process.stdout.write(
    `Recorded ${recorded.length} of ${battles} battles, ${steps} steps (${tied} stopped at a speed tie).\n`,
  );
}

main();
