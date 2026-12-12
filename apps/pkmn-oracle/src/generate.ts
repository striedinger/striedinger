import type { Battle as ShowdownBattle, Pokemon, Side } from "pokemon-showdown";
import type { EffectState } from "pokemon-showdown/dist/sim/pokemon.js";
import type { PokemonSet as ShowdownSet } from "pokemon-showdown/dist/sim/teams.js";

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import showdown from "pokemon-showdown";

import {
  WEATHERS,
  TERRAINS,
  PSEUDO_WEATHERS,
  SIDE_CONDITIONS,
  TERRAIN_MOVES,
  ABILITIES,
  ITEMS,
  BORROWED,
  PKMN_ONLY_FIELDS,
  CHARGING_FIELDS,
  ID_PREFIXES,
} from "./mappings.ts";
import { sampleSchema, statTable, type SampleDex, type SampleMove } from "./sample.ts";

const { Battle, Dex, Pokemon: ShowdownPokemon, toID } = showdown;

type StatName = "hp" | "atk" | "def" | "spa" | "spd" | "spe";
type StatTable = Readonly<Record<StatName, number>>;
type Choice =
  | { readonly move: number }
  | { readonly terastallize: number }
  | { readonly moveAt: readonly [number, number] }
  | { readonly terastallizeAt: readonly [number, number] }
  | { readonly switch: number }
  | "shift"
  | "pass";
type GameType = "singles" | "doubles" | "triples" | "freeforall";

interface PokemonSet {
  readonly name: string;
  readonly species: string;
  readonly item: string | null;
  readonly ability: string | null;
  readonly moves: readonly string[];
  readonly nature: string;
  readonly evs: StatTable;
  readonly ivs: StatTable;
  readonly level: number;
  readonly teraType: string;
}

interface Timed {
  readonly name: string;
  readonly duration: number | null;
}

interface PokemonSnapshot {
  readonly hp: number;
  readonly status: string | null;
  readonly item: string | null;
  readonly pp: readonly number[];
}

interface PositionSnapshot {
  readonly boosts: readonly number[];
  readonly substitute: number | null;
  readonly confused: boolean;
  readonly terastallized: boolean;
}

interface SideSnapshot {
  readonly active: readonly number[];
  readonly team: readonly PokemonSnapshot[];
  readonly positions: readonly PositionSnapshot[];
  readonly conditions: readonly (Timed & { readonly layers: number })[];
}

interface Snapshot {
  readonly turn: number;
  readonly weather: Timed | null;
  readonly terrain: Timed | null;
  readonly pseudoWeathers: readonly Timed[];
  readonly winner: string | null;
  readonly sides: readonly SideSnapshot[];
}

interface RecordedBattle {
  readonly gameType: GameType;
  readonly seed: string;
  readonly teams: readonly (readonly PokemonSet[])[];
  readonly stats: readonly (readonly StatTable[])[];
  readonly start: Snapshot;
  readonly steps: readonly {
    readonly choices: readonly (readonly Choice[])[];
    readonly after: Snapshot;
  }[];
  readonly stopped: "finished" | "speed_tie" | "step_limit";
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

function injectedName(name: string): string {
  return `${ID_PREFIXES[name] ?? ""}${name} pkmn`;
}

function lookup(table: Readonly<Record<string, string>>, key: string, kind: string): string {
  const value = table[key];
  if (value === undefined) throw new Error(`No Showdown equivalent for ${kind} ${key}`);
  return value;
}

function reverse(table: Readonly<Record<string, string>>): Map<string, string> {
  return new Map(
    Object.entries(table).map(([ours, theirs]: readonly [string, string]) => [toID(theirs), ours]),
  );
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

function toShowdownMove<MoveType extends SampleMove>(
  move: Readonly<MoveType>,
  num: number,
): Record<string, unknown> {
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
    ...Object.fromEntries(
      Object.entries(move).filter(([field]: readonly [string, unknown]) => !omitted.has(field)),
    ),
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

function injectSample<SampleType extends SampleDex>(sample: Readonly<SampleType>): void {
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
    .filter((move: { readonly semiInvulnerable?: unknown }) => move.semiInvulnerable === true)
    .map((move: { readonly name: string }) => toID(injectedName(move.name)));
  const prototype: {
    readonly isSemiInvulnerable: <Member extends Pokemon>(this: Readonly<Member>) => EffectState;
  } = ShowdownPokemon.prototype;
  const { isSemiInvulnerable } = prototype;
  ShowdownPokemon.prototype.isSemiInvulnerable = function isInjectedSemiInvulnerable<
    Member extends Pokemon,
  >(this: Readonly<Member>) {
    const injected = semiInvulnerable.find((id: string) => id in this.volatiles);
    return (
      (injected === undefined ? undefined : this.volatiles[injected]) ??
      isSemiInvulnerable.call(this)
    );
  };
}

function aliasTerrainMoves<Terrain extends SampleDex["terrains"][number]>(
  terrain: Readonly<Terrain>,
): void {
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
  condition.onBasePower = withAliases(onBasePower, aliases);
}

function withAliases<Arena, Source, Target, Move extends { readonly id: string }>(
  handler: (
    this: Arena,
    basePower: number,
    attacker: Source,
    defender: Target,
    move: Move,
  ) => number | void,
  aliases: ReadonlyMap<string, string>,
) {
  return function aliasedOnBasePower(
    this: Arena,
    basePower: number,
    attacker: Source,
    defender: Target,
    move: Move,
  ) {
    const alias = aliases.get(move.id);
    return handler.call(
      this,
      basePower,
      attacker,
      defender,
      alias === undefined ? move : { ...move, id: toID(alias) },
    );
  };
}

function randomSet<SampleType extends SampleDex>(
  random: (bound: number) => number,
  sample: Readonly<SampleType>,
  slot: number,
): PokemonSet {
  const moves: string[] = [];
  while (moves.length < 4) {
    const name = pick(random, sample.moves).name;
    if (!moves.includes(name)) moves.push(name);
  }
  const evs: Record<StatName, number> = { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 };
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

function slotOf(pokemon: { readonly name: string }): number {
  return Number(pokemon.name.slice("slot".length));
}

function bySlot<SideType extends Side>(side: Readonly<SideType>): Pokemon[] {
  return side.pokemon.toSorted(
    (left: { readonly name: string }, right: { readonly name: string }) =>
      slotOf(left) - slotOf(right),
  );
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

function snapshotPosition<ActiveType extends Pokemon>(
  active: Readonly<ActiveType>,
): PositionSnapshot {
  const substitute = active.volatiles["substitute"];
  return {
    boosts: BOOST_NAMES.map((name) => active.boosts[name]),
    substitute: typeof substitute?.["hp"] === "number" ? substitute["hp"] : null,
    confused: "confusion" in active.volatiles,
    terastallized: active.terastallized !== undefined,
  };
}

function snapshotSide<SideType extends Side>(side: Readonly<SideType>): SideSnapshot {
  const actives = side.active;
  const conditions = Object.entries(side.sideConditions).map(
    ([id, state]: readonly [string, { readonly duration?: number; readonly layers?: number }]) => {
      const effect = state;
      return {
        name: sampleName(OUR_SIDE_CONDITIONS, id),
        duration: effect.duration ?? null,
        layers: effect.layers ?? 1,
      };
    },
  );
  return {
    active: actives.map(function mapSlotOf<EntryValueType extends Pokemon>(
      entryValue: Readonly<EntryValueType>,
    ) {
      return slotOf(entryValue);
    }),
    team: bySlot(side).map(<Member extends Pokemon>(pokemon: Readonly<Member>) => ({
      hp: pokemon.hp,
      status: pokemon.status === "" || pokemon.hp === 0 ? null : pokemon.status,
      item: pokemon.item === "" ? null : (OUR_ITEMS.get(pokemon.item) ?? null),
      pp: pokemon.baseMoveSlots.map((slot: { readonly pp: number }) => slot.pp),
    })),
    positions: actives.map(function mapSnapshotPosition<EntryValueType extends Pokemon>(
      entryValue: Readonly<EntryValueType>,
    ) {
      return snapshotPosition(entryValue);
    }),
    conditions: conditions.toSorted((left: Timed, right: Timed) =>
      left.name.localeCompare(right.name),
    ),
  };
}

function snapshot<BattleType extends ShowdownBattle>(battle: Readonly<BattleType>): Snapshot {
  const { field } = battle;
  let winner: Snapshot["winner"] = null;
  const name = battle.winner ?? "";
  if (battle.ended) winner = name === "" ? "tie" : name;
  return {
    turn: battle.turn,
    weather: timed(OUR_WEATHERS, field.weather, field.weatherState.duration),
    terrain: timed(OUR_TERRAINS, field.terrain, field.terrainState.duration),
    pseudoWeathers: Object.entries(field.pseudoWeather)
      .map(
        ([id, state]: readonly [
          string,
          { readonly duration?: number; readonly layers?: number },
        ]) => ({
          name: sampleName(OUR_PSEUDO_WEATHERS, id),
          duration: state.duration ?? null,
        }),
      )
      .toSorted((left: Timed, right: Timed) => left.name.localeCompare(right.name)),
    winner,
    sides: battle.sides.map(snapshotSide),
  };
}

interface SideChoices {
  readonly ours: readonly Choice[];
  readonly theirs: string | null;
}

function chooseForSide<SideType extends Side>(
  side: Readonly<SideType>,
  random: (bound: number) => number,
): SideChoices {
  const request = side.activeRequest;
  const count = side.active.length;
  if (request === null || request.wait === true) {
    return { ours: Array.from({ length: count }, () => "pass"), theirs: null };
  }
  if (request.teamPreview === true) throw new Error("Team preview should be resolved already");
  const taken = new Set<number>();
  const bench = () => {
    const available: number[] = [];
    for (const [position, pokemon] of side.pokemon.entries()) {
      if (!pokemon.fainted && !pokemon.isActive && !taken.has(position)) available.push(position);
    }
    return available;
  };
  const ours: Choice[] = [];
  const theirs: string[] = [];
  const pass = () => {
    ours.push("pass");
    theirs.push("pass");
  };
  const switchTo = (position: number) => {
    const pokemon = side.pokemon[position];
    if (!pokemon) throw new Error("Unknown bench position");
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
        user.baseMoveSlots.findIndex((slot: { readonly id: string }) => slot.id === id),
      );
    const moves = [];
    for (const [moveIndex, move] of active.moves.entries()) {
      if (move.disabled !== true && typeof move.disabled !== "string")
        moves.push({ move, moveIndex });
    }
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

function observe<Args extends unknown[], Result>(
  method: (...args: Args) => Result,
  before: (...args: NoInfer<Args>) => void,
  after?: () => void,
): (...args: Args) => Result {
  return (...args: Args) => {
    before(...args);
    try {
      return method(...args);
    } finally {
      after?.();
    }
  };
}
function createWatchedBattle(gameType: GameType, seed: string) {
  const format = Dex.formats.get(FORMATS[gameType], true);
  const battle = new Battle({
    formatid: format.id,
    format:
      gameType === "triples" || gameType === "freeforall" ? withGameType(format, gameType) : format,
    seed: `gen5,${seed}`,
  });

  let seen = false;
  type Sorting = "residual" | "modifyDamage" | "disableMove" | "eachEvent" | "runSwitch" | "queue";
  let next: Sorting | null = null;
  let sorting: Sorting | null = null;
  battle.fieldEvent = observe(
    battle.fieldEvent.bind(battle),
    (event: unknown, ..._details: readonly unknown[]) => {
      if (event === "Residual") next = "residual";
    },
  );
  battle.eachEvent = observe(battle.eachEvent.bind(battle), () => {
    next = "eachEvent";
  });
  const sortQueue = battle.queue.sort.bind(battle.queue);
  battle.queue.sort = () => {
    next = "queue";
    return sortQueue();
  };
  battle.actions.runSwitch = observe(battle.actions.runSwitch.bind(battle.actions), () => {
    next = "runSwitch";
  });
  battle.runEvent = observe(
    battle.runEvent.bind(battle),
    (event: unknown, ..._details: readonly unknown[]) => {
      if (event === "ModifyDamage") next = "modifyDamage";
      if (event === "DisableMove") next = "disableMove";
    },
    () => {
      if (next === "modifyDamage" || next === "disableMove") next = null;
    },
  );
  battle.speedSort = observe(
    battle.speedSort.bind(battle),
    () => {
      sorting = next;
      next = null;
    },
    () => {
      sorting = null;
    },
  );
  battle.prng.shuffle = observe(
    battle.prng.shuffle.bind(battle.prng),
    (items: readonly unknown[], start = 0, end = items.length) => {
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
    },
  );
  return { battle, speedTieSeen: () => seen };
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
function recordBattle<SampleType extends SampleDex>(
  index: number,
  sample: Readonly<SampleType>,
  gameType: GameType,
): RecordedBattle | null {
  const random = createRandom(index);
  const teamSize = TEAM_SIZE[gameType];
  const players = gameType === "freeforall" ? 4 : 2;
  const teams = Array.from({ length: players }, () =>
    Array.from({ length: teamSize }, (_, slot) => randomSet(random, sample, slot)),
  );
  const seed = hexSeed(index);
  const { battle, speedTieSeen } = createWatchedBattle(gameType, seed);
  for (const [player, team] of teams.entries()) {
    battle.setPlayer(playerId(player), {
      name: `p${player + 1}`,
      team: team.map(function mapToShowdownSet(entryValue) {
        return toShowdownSet(entryValue);
      }),
    });
  }
  const order = `team ${Array.from({ length: teamSize }, (_, slot) => slot + 1).join("")}`;
  battle.makeChoices(...teams.map(() => order));
  const stats = battle.sides.map(<Team extends Side>(side: Readonly<Team>) =>
    bySlot(side).map(<Member extends Pokemon>({ storedStats, maxhp }: Readonly<Member>) => ({
      hp: maxhp,
      atk: storedStats.atk,
      def: storedStats.def,
      spa: storedStats.spa,
      spd: storedStats.spd,
      spe: storedStats.spe,
    })),
  );
  const steps: RecordedBattle["steps"][number][] = [];
  const recorded: RecordedBattle = {
    gameType,
    seed,
    teams,
    stats,
    start: snapshot(battle),
    steps,
    stopped: "finished",
  };
  if (speedTieSeen()) return null;
  while (!battle.ended) {
    if (recorded.steps.length >= STEP_LIMIT) return { ...recorded, stopped: "step_limit" };
    const choices = battle.sides.map(<Team extends Side>(side: Readonly<Team>) =>
      chooseForSide(side, random),
    );
    for (const [sideIndex, choice] of choices.entries()) {
      if (choice.theirs !== null) battle.choose(playerId(sideIndex), choice.theirs);
    }
    if (speedTieSeen()) return { ...recorded, stopped: "speed_tie" };
    steps.push({ choices: choices.map(({ ours }) => ours), after: snapshot(battle) });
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
