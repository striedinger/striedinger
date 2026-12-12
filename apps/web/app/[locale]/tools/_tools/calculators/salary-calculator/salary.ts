import { mapKeys } from "../../../../../../lib/values";
export const payPeriods = [
  "hourly",
  "daily",
  "weekly",
  "biweekly",
  "semimonthly",
  "monthly",
  "yearly",
] as const;

export type PayPeriod = (typeof payPeriods)[number];

export interface WorkSchedule {
  readonly daysPerWeek: number;
  readonly hoursPerWeek: number;
  readonly weeksPerYear: number;
}

function periodsPerYear(period: PayPeriod, schedule: WorkSchedule) {
  switch (period) {
    case "hourly":
      return schedule.hoursPerWeek * schedule.weeksPerYear;
    case "daily":
      return schedule.daysPerWeek * schedule.weeksPerYear;
    case "weekly":
      return schedule.weeksPerYear;
    case "biweekly":
      return 26;
    case "semimonthly":
      return 24;
    case "monthly":
      return 12;
    case "yearly":
      return 1;
    default:
      throw new RangeError("Unexpected period");
  }
}

export function convertPay(amount: number, period: PayPeriod, schedule: WorkSchedule) {
  const yearly = amount * periodsPerYear(period, schedule);
  return mapKeys(payPeriods, function payFor(target) {
    const count = periodsPerYear(target, schedule);
    return count > 0 ? yearly / count : Number.NaN;
  });
}

export interface FreelanceInput {
  readonly daysPerWeek: number;
  readonly expenses: number;
  readonly holidays: number;
  readonly hoursPerWeek: number;
  readonly netIncome: number;
  readonly taxRatePercent: number;
  readonly utilizationPercent: number;
  readonly vacationWeeks: number;
}

export function freelanceRate(input: FreelanceInput) {
  const profitBeforeTax = input.netIncome / (1 - input.taxRatePercent / 100);
  const revenue = profitBeforeTax + input.expenses;
  const hoursPerDay = input.daysPerWeek > 0 ? input.hoursPerWeek / input.daysPerWeek : 0;
  const workingHours = Math.max(
    0,
    (52 - input.vacationWeeks) * input.hoursPerWeek - input.holidays * hoursPerDay,
  );
  const billableHours = (workingHours * input.utilizationPercent) / 100;
  const hourlyRate = billableHours > 0 ? revenue / billableHours : Number.NaN;
  return {
    revenue,
    tax: profitBeforeTax - input.netIncome,
    workingHours,
    billableHours,
    hourlyRate,
    dayRate: hourlyRate * hoursPerDay,
    monthlyRevenue: revenue / 12,
  };
}
