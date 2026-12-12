export type TipRounding = "none" | "per-person" | "total";

interface EvenSplitInput {
  readonly bill: number;
  readonly people: number;
  readonly rounding: TipRounding;
  readonly tax: number;
  readonly tipOnPreTax: boolean;
  readonly tipPercent: number;
}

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
  readonly amount: number;
}

interface UnevenSplitInput {
  readonly people: readonly UnevenPerson[];
  readonly shared: number;
  readonly tax: number;
  readonly tipOnPreTax: boolean;
  readonly tipPercent: number;
}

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

export function sumAmounts(text: string) {
  const parts = text
    .split(/[+\n;]/u)
    .map(function trimPart(part) {
      return part.trim();
    })
    .filter(Boolean);
  let sum = 0;
  for (const part of parts) {
    const normalized = part.includes(".") ? part.replaceAll(",", "") : part.replace(",", ".");
    if (!/^-?\d*\.?\d+$/u.test(normalized)) return Number.NaN;
    sum += Number(normalized);
  }
  return sum;
}
