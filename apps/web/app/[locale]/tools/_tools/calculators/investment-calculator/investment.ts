export type CompoundingFrequency =
  | "annually"
  | "semiannually"
  | "quarterly"
  | "monthly"
  | "daily"
  | "continuously";

const compoundsPerYear: Readonly<Record<Exclude<CompoundingFrequency, "continuously">, number>> = {
  annually: 1,
  semiannually: 2,
  quarterly: 4,
  monthly: 12,
  daily: 365,
};

/** How much a balance grows in one month at an annual rate compounded at a frequency. */
function monthlyGrowthFactor(annualRatePercent: number, compounding: CompoundingFrequency) {
  const rate = annualRatePercent / 100;
  if (compounding === "continuously") return Math.exp(rate / 12);
  const periods = compoundsPerYear[compounding];
  return (1 + rate / periods) ** (periods / 12);
}

export type ContributionFrequency = "monthly" | "yearly";
export type ContributionTiming = "start" | "end";

export interface GrowthInput {
  annualRatePercent: number;
  compounding: CompoundingFrequency;
  contribution: number;
  /** How much contributions rise each year, in percent. */
  contributionGrowthPercent: number;
  contributionFrequency: ContributionFrequency;
  contributionTiming: ContributionTiming;
  principal: number;
  years: number;
}

export interface GrowthYear {
  balance: number;
  contributions: number;
  interest: number;
  totalContributions: number;
  totalInterest: number;
  year: number;
}

const maxYears = 100;

/** Grows an investment month by month with contributions, returning a year-by-year summary. */
export function simulateGrowth(input: GrowthInput) {
  const factor = monthlyGrowthFactor(input.annualRatePercent, input.compounding);
  const years = Math.min(Math.max(0, Math.round(input.years)), maxYears);
  const summary: GrowthYear[] = [];
  let balance = input.principal;
  let totalContributions = 0;
  let totalInterest = 0;
  for (let year = 1; year <= years; year += 1) {
    const contribution =
      input.contribution * (1 + input.contributionGrowthPercent / 100) ** (year - 1);
    let yearContributions = 0;
    let yearInterest = 0;
    for (let month = 0; month < 12; month += 1) {
      const contributesThisMonth =
        input.contributionFrequency === "monthly" ||
        month === (input.contributionTiming === "start" ? 0 : 11);
      if (contributesThisMonth && input.contributionTiming === "start") {
        balance += contribution;
        yearContributions += contribution;
      }
      const interest = balance * (factor - 1);
      balance += interest;
      yearInterest += interest;
      if (contributesThisMonth && input.contributionTiming === "end") {
        balance += contribution;
        yearContributions += contribution;
      }
    }
    totalContributions += yearContributions;
    totalInterest += yearInterest;
    summary.push({
      year,
      contributions: yearContributions,
      interest: yearInterest,
      totalContributions,
      totalInterest,
      balance,
    });
  }
  return { years: summary, finalBalance: balance, totalContributions, totalInterest };
}

/** Interest that does not compound: principal × rate × time. */
export function simpleInterest(principal: number, annualRatePercent: number, years: number) {
  const interest = (principal * annualRatePercent * years) / 100;
  return { interest, total: principal + interest };
}

/**
 * The monthly deposit that reaches `target` in `months`, starting from `current`, with
 * deposits at the end of each month and monthly compounding.
 */
export function monthlySavingNeeded(
  target: number,
  current: number,
  annualRatePercent: number,
  months: number,
) {
  if (months <= 0) return Number.NaN;
  const rate = annualRatePercent / 100 / 12;
  if (rate === 0) return Math.max(0, (target - current) / months);
  const growth = (1 + rate) ** months;
  return Math.max(0, ((target - current * growth) * rate) / (growth - 1));
}

/** How many months of deposits reach `target`, or `Infinity` when it is never reached. */
export function monthsToReachGoal(
  target: number,
  current: number,
  annualRatePercent: number,
  monthlyDeposit: number,
) {
  if (current >= target) return 0;
  const rate = annualRatePercent / 100 / 12;
  if (rate === 0) {
    return monthlyDeposit > 0 ? Math.ceil((target - current) / monthlyDeposit) : Infinity;
  }
  const numerator = target * rate + monthlyDeposit;
  const denominator = current * rate + monthlyDeposit;
  if (denominator <= 0) return Infinity;
  return Math.ceil(Math.log(numerator / denominator) / Math.log(1 + rate) - 1e-9);
}

/** Years to double at a rate: the rule of 72 estimate and the exact figure. */
export function doublingTime(annualRatePercent: number) {
  return {
    ruleOf72: 72 / annualRatePercent,
    exact: Math.log(2) / Math.log(1 + annualRatePercent / 100),
  };
}

/** The compound annual growth rate between two values, in percent. */
export function compoundAnnualGrowthRate(startValue: number, endValue: number, years: number) {
  if (startValue <= 0 || years <= 0 || endValue < 0) return Number.NaN;
  return ((endValue / startValue) ** (1 / years) - 1) * 100;
}

/** Return on investment, in total and per year, in percent. */
export function returnOnInvestment(cost: number, finalValue: number, years: number) {
  const gain = finalValue - cost;
  return {
    gain,
    roi: cost === 0 ? Number.NaN : (gain / cost) * 100,
    annualized: compoundAnnualGrowthRate(cost, finalValue, years),
  };
}

/** What an amount costs after inflation, and what it is worth in today's money. */
export function inflationImpact(amount: number, annualRatePercent: number, years: number) {
  const factor = (1 + annualRatePercent / 100) ** years;
  return { futureCost: amount * factor, purchasingPower: amount / factor };
}
