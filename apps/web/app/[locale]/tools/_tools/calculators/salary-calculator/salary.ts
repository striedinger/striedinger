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
  daysPerWeek: number;
  hoursPerWeek: number;
  /** Paid weeks in a year: 52 when vacation is paid, fewer when it is not. */
  weeksPerYear: number;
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
  }
}

/** Expresses pay given for one period as pay for every other period. */
export function convertPay(amount: number, period: PayPeriod, schedule: WorkSchedule) {
  const yearly = amount * periodsPerYear(period, schedule);
  return Object.fromEntries(
    payPeriods.map(function payFor(target) {
      const count = periodsPerYear(target, schedule);
      return [target, count > 0 ? yearly / count : Number.NaN];
    }),
  ) as Record<PayPeriod, number>;
}

export interface FreelanceInput {
  daysPerWeek: number;
  /** Yearly business costs: software, equipment, insurance, accounting. */
  expenses: number;
  holidays: number;
  hoursPerWeek: number;
  /** Income wanted after expenses and taxes. */
  netIncome: number;
  taxRatePercent: number;
  /** The share of working hours that can be billed to clients, in percent. */
  utilizationPercent: number;
  vacationWeeks: number;
}

/** The hourly and day rates that cover a target net income, expenses, taxes, and time off. */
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
