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

function monthlyGrowthFactor(annualRatePercent: number, compounding: CompoundingFrequency) {
  const rate = annualRatePercent / 100;
  if (compounding === "continuously") return Math.exp(rate / 12);
  const periods = compoundsPerYear[compounding];
  return (1 + rate / periods) ** (periods / 12);
}

export type ContributionFrequency = "monthly" | "yearly";
export type ContributionTiming = "start" | "end";

export interface GrowthInput {
  readonly annualRatePercent: number;
  readonly compounding: CompoundingFrequency;
  readonly contribution: number;
  readonly contributionGrowthPercent: number;
  readonly contributionFrequency: ContributionFrequency;
  readonly contributionTiming: ContributionTiming;
  readonly principal: number;
  readonly years: number;
}

export interface GrowthYear {
  readonly balance: number;
  readonly contributions: number;
  readonly interest: number;
  readonly totalContributions: number;
  readonly totalInterest: number;
  readonly year: number;
}

const maxYears = 100;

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

export function simpleInterest(principal: number, annualRatePercent: number, years: number) {
  const interest = (principal * annualRatePercent * years) / 100;
  return { interest, total: principal + interest };
}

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

export function doublingTime(annualRatePercent: number) {
  return {
    ruleOf72: 72 / annualRatePercent,
    exact: Math.log(2) / Math.log(1 + annualRatePercent / 100),
  };
}

export function compoundAnnualGrowthRate(startValue: number, endValue: number, years: number) {
  if (startValue <= 0 || years <= 0 || endValue < 0) return Number.NaN;
  return ((endValue / startValue) ** (1 / years) - 1) * 100;
}

export function returnOnInvestment(cost: number, finalValue: number, years: number) {
  const gain = finalValue - cost;
  return {
    gain,
    roi: cost === 0 ? Number.NaN : (gain / cost) * 100,
    annualized: compoundAnnualGrowthRate(cost, finalValue, years),
  };
}

export function inflationImpact(amount: number, annualRatePercent: number, years: number) {
  const factor = (1 + annualRatePercent / 100) ** years;
  return { futureCost: amount * factor, purchasingPower: amount / factor };
}
