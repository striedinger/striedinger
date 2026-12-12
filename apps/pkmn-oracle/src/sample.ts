import { z } from "zod";

export const statTable = z.object({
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
export const sampleSchema = z.object({
  types: z.array(named),
  terrains: z.array(named.extend({ moveBasePowerModifiers: z.array(modifierSchema).optional() })),
  natures: z.array(named),
  species: z.array(named.extend({ types: z.array(z.string()), baseStats: statTable })),
  moves: z.array(moveSchema),
  abilities: z.array(named),
  items: z.array(named),
});
export type SampleDex = z.infer<typeof sampleSchema>;
export type SampleMove = z.infer<typeof moveSchema>;
export type TerrainMoveModifier = z.infer<typeof modifierSchema>;
