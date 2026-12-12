import type { TerrainMoveModifier } from "./sample.ts";
export const WEATHERS: Record<string, string> = {
  Rain: "raindance",
  Sun: "sunnyday",
  Sandstorm: "sandstorm",
  Snow: "snowscape",
};
export const TERRAINS: Record<string, string> = {
  "Charged Field": "electricterrain",
  Overgrowth: "grassyterrain",
  "Mist Field": "mistyterrain",
  "Mind Field": "psychicterrain",
};
export const PSEUDO_WEATHERS: Record<string, string> = {
  "Twisted Room": "trickroom",
};
export const SIDE_CONDITIONS: Record<string, string> = {
  "Jagged Stones": "stealthrock",
  Caltrops: "spikes",
  "Mirror Wall": "reflect",
  "Prism Veil": "lightscreen",
  Barbs: "toxicspikes",
  "Silk Snare": "stickyweb",
  Rampart: "wideguard",
};
export const TERRAIN_MOVES: Record<
  string,
  Record<string, { readonly as: string; readonly expect: TerrainMoveModifier }>
> = {
  Overgrowth: {
    Tremor: {
      as: "earthquake",
      expect: { move: "Tremor", modifier: [1, 2], grounded: "target" },
    },
  },
};
export const ABILITIES: Record<string, string> = {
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
export const ITEMS: Record<string, string> = {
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
  readonly from: string;
  readonly callbacks: readonly string[];
  readonly expect?: Record<string, unknown>;
  readonly omit?: readonly string[];
}
export const BORROWED: Record<string, Borrowed> = {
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
export const PKMN_ONLY_FIELDS = [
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
export const CHARGING_FIELDS = ["chargeBoosts", "chargeSkippedIn", "semiInvulnerable"];

export const ID_PREFIXES: Record<string, string> = { Sunlance: "Solarb " };
