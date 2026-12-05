export type TipRounding = "none" | "per-person" | "total";

interface EvenSplitInput {
  /** The bill before tax. */
  bill: number;
  people: number;
  rounding: TipRounding;
  /** Tax added on top of the bill. */
  tax: number;
  tipOnPreTax: boolean;
  tipPercent: number;
}

/** Tips a bill and splits it evenly, rounding up to whole currency units when asked. */
export function splitEvenly({
  bill,
  people,
  rounding,
  tax,
  tipOnPreTax,
  tipPercent,
}: EvenSplitInput) {
  const headcount = Math.max(1, Math.floor(people));
  const tipBase = tipOnPreTax ? bill : bill + tax;
  const billWithTax = bill + tax;
  let total = billWithTax + (tipBase * tipPercent) / 100;
  if (rounding === "per-person") total = Math.ceil(roundCents(total / headcount)) * headcount;
  if (rounding === "total") total = Math.ceil(roundCents(total));
  const tip = total - billWithTax;
  return {
    tip,
    total,
    perPerson: total / headcount,
    tipPerPerson: tip / headcount,
    effectiveTipPercent: tipBase === 0 ? 0 : (tip / tipBase) * 100,
  };
}

function roundCents(value: number) {
  return Math.round(value * 1e6) / 1e6;
}

interface UnevenPerson {
  /** What this person ordered, before tax. */
  amount: number;
}

interface UnevenSplitInput {
  people: readonly UnevenPerson[];
  /** Items everyone shares, split equally, before tax. */
  shared: number;
  tax: number;
  tipOnPreTax: boolean;
  tipPercent: number;
}

/** Splits a bill by what each person ordered, sharing tax in proportion and tip on each share. */
export function splitUnevenly({ people, shared, tax, tipOnPreTax, tipPercent }: UnevenSplitInput) {
  const sharedEach = people.length > 0 ? shared / people.length : 0;
  const subtotal =
    people.reduce(function addAmount(sum, person) {
      return sum + person.amount;
    }, 0) + shared;
  return people.map(function splitPerson(person) {
    const own = person.amount + sharedEach;
    const taxShare = subtotal === 0 ? 0 : (tax * own) / subtotal;
    const tip = ((tipOnPreTax ? own : own + taxShare) * tipPercent) / 100;
    return { subtotal: own, tax: taxShare, tip, total: own + taxShare + tip };
  });
}

/**
 * Adds up amounts typed as `12.50 + 8 + 3`, accepting a decimal comma in parts without a
 * point. Returns `NaN` for text that is not a sum of numbers, and 0 for empty text.
 */
export function sumAmounts(text: string) {
  const parts = text
    .split(/[+\n;]/)
    .map(function trimPart(part) {
      return part.trim();
    })
    .filter(Boolean);
  let sum = 0;
  for (const part of parts) {
    const normalized = part.includes(".") ? part.replaceAll(",", "") : part.replace(",", ".");
    if (!/^-?\d*\.?\d+$/.test(normalized)) return Number.NaN;
    sum += Number(normalized);
  }
  return sum;
}
