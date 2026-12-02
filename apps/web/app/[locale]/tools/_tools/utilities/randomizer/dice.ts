import { randomInteger, type RandomSource } from "./secure-random";

interface DiceTerm {
  count: number;
  sign: 1 | -1;
  sides: number;
}

export interface DiceFormula {
  dice: DiceTerm[];
  modifier: number;
}

export interface DiceRoll {
  formula: string;
  rolls: { sides: number; sign: 1 | -1; values: number[] }[];
  modifier: number;
  total: number;
}

const maximumDice = 100;
const maximumSides = 1_000;

/** Reads dice notation such as `3d6+2`, `d20`, `2d10-1`, `d%`, or `4d6 + 1d4 + 3`. */
export function parseDiceNotation(notation: string): DiceFormula | undefined {
  const compact = notation.replaceAll(/\s+/g, "").toLowerCase();
  if (!compact) return undefined;
  const termPattern = /([+-]?)(?:(\d*)d(\d+|%)|(\d+))/y;
  const formula: DiceFormula = { dice: [], modifier: 0 };
  let totalDice = 0;
  while (termPattern.lastIndex < compact.length) {
    const start = termPattern.lastIndex;
    const match = termPattern.exec(compact);
    if (!match || (start > 0 && !match[1])) return undefined;
    const sign = match[1] === "-" ? -1 : 1;
    if (match[4] !== undefined) {
      formula.modifier += sign * Number(match[4]);
      continue;
    }
    const count = match[2] ? Number(match[2]) : 1;
    const sides = match[3] === "%" ? 100 : Number(match[3]);
    totalDice += count;
    if (count < 1 || sides < 2 || sides > maximumSides || totalDice > maximumDice) return undefined;
    formula.dice.push({ count, sides, sign });
  }
  return formula.dice.length > 0 ? formula : undefined;
}

/** Writes a formula back as normalized notation, such as `3d6+2`. */
export function formatDiceFormula({ dice, modifier }: DiceFormula) {
  const terms = dice.map(function formatTerm(term, index) {
    const prefix = term.sign < 0 ? "-" : index > 0 ? "+" : "";
    return `${prefix}${term.count}d${term.sides}`;
  });
  if (modifier) terms.push(modifier > 0 ? `+${modifier}` : String(modifier));
  return terms.join("");
}

/** Rolls every die in a formula and adds the modifier. */
export function rollDice(formula: DiceFormula, random?: RandomSource): DiceRoll {
  const rolls = formula.dice.map(function rollTerm(term) {
    return {
      sides: term.sides,
      sign: term.sign,
      values: Array.from({ length: term.count }, function rollDie() {
        return randomInteger(1, term.sides, random);
      }),
    };
  });
  const diceTotal = rolls.reduce(function addTerm(sum, roll) {
    return (
      sum +
      roll.sign *
        roll.values.reduce(function addValue(termSum, value) {
          return termSum + value;
        }, 0)
    );
  }, 0);
  return {
    formula: formatDiceFormula(formula),
    rolls,
    modifier: formula.modifier,
    total: diceTotal + formula.modifier,
  };
}
