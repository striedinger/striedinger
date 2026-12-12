import { hasText } from "../../../../../../lib/values";
import { randomInteger, type RandomSource } from "./secure-random";

interface DiceTerm {
  readonly count: number;
  readonly sign: 1 | -1;
  readonly sides: number;
}

export interface DiceFormula {
  readonly dice: DiceTerm[];
  modifier: number;
}

export interface DiceRoll {
  readonly formula: string;
  readonly rolls: readonly {
    readonly sides: number;
    readonly sign: 1 | -1;
    readonly values: readonly number[];
  }[];
  readonly modifier: number;
  readonly total: number;
}

const maximumDice = 100;
const maximumSides = 1_000;

export function parseDiceNotation(notation: string): DiceFormula | undefined {
  const compact = notation.replaceAll(/\s+/gu, "").toLowerCase();
  if (!compact) return undefined;
  const termPattern = /([+-]?)(?:(\d*)d(\d+|%)|(\d+))/uy;
  const formula: DiceFormula = { dice: [], modifier: 0 };
  let totalDice = 0;
  while (termPattern.lastIndex < compact.length) {
    const start = termPattern.lastIndex;
    const match = termPattern.exec(compact);
    if (!match || (start > 0 && !hasText(match[1]))) return undefined;
    const sign = match[1] === "-" ? -1 : 1;
    if (match[4] !== undefined) {
      formula.modifier += sign * Number(match[4]);
      continue;
    }
    const count = hasText(match[2]) ? Number(match[2]) : 1;
    const sides = match[3] === "%" ? 100 : Number(match[3]);
    totalDice += count;
    if (count < 1 || sides < 2 || sides > maximumSides || totalDice > maximumDice) return undefined;
    formula.dice.push({ count, sides, sign });
  }
  return formula.dice.length > 0 ? formula : undefined;
}

function formatDiceFormula<Props extends DiceFormula>({ dice, modifier }: Readonly<Props>) {
  const terms = dice.map(function formatTerm(term, index) {
    const prefix = term.sign < 0 ? "-" : index > 0 ? "+" : "";
    return `${prefix}${term.count}d${term.sides}`;
  });
  if (modifier) terms.push(modifier > 0 ? `+${modifier}` : String(modifier));
  return terms.join("");
}

export function rollDice<FormulaType extends DiceFormula>(
  formula: Readonly<FormulaType>,
  random?: RandomSource,
): DiceRoll {
  const rolls = formula.dice.map(function rollTerm(term) {
    return {
      sides: term.sides,
      sign: term.sign,
      values: Array.from({ length: term.count }, function rollDie() {
        return randomInteger(1, term.sides, random);
      }),
    };
  });
  const diceTotal = rolls.reduce(function addTerm(
    sum,
    roll: { readonly sign: number; readonly values: readonly number[] },
  ) {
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
