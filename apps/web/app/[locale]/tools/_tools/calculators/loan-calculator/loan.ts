export type PaymentFrequency = "monthly" | "biweekly" | "weekly";

export const periodsPerYear: Readonly<Record<PaymentFrequency, number>> = {
  monthly: 12,
  biweekly: 26,
  weekly: 52,
};

/** The level payment that repays `principal` over `periods` at a periodic rate. */
export function levelPayment(principal: number, periodicRate: number, periods: number) {
  if (periods <= 0) return Number.NaN;
  if (periodicRate === 0) return principal / periods;
  return (principal * periodicRate) / (1 - (1 + periodicRate) ** -periods);
}

export interface AmortizationRow {
  balance: number;
  interest: number;
  payment: number;
  period: number;
  /** Mortgage insurance charged with this payment. */
  pmi: number;
  principal: number;
}

interface AmortizationInput {
  annualRatePercent: number;
  /** Paid on top of the scheduled payment, all of it toward principal. */
  extraPayment: number;
  perYear: number;
  /** Mortgage insurance per payment, charged while the balance is above `pmiUntilBalance`. */
  pmiPerPeriod?: number;
  pmiUntilBalance?: number;
  principal: number;
  termPeriods: number;
}

const maxPeriods = 52 * 100;

/** Builds the payment schedule of a fixed-rate loan, paying it off early with extra payments. */
export function amortize({
  annualRatePercent,
  extraPayment,
  perYear,
  pmiPerPeriod = 0,
  pmiUntilBalance = 0,
  principal,
  termPeriods,
}: AmortizationInput) {
  const periodicRate = annualRatePercent / 100 / perYear;
  const periods = Math.min(Math.round(termPeriods), maxPeriods);
  const payment = levelPayment(principal, periodicRate, periods);
  const rows: AmortizationRow[] = [];
  if (!(principal > 0) || !Number.isFinite(payment)) {
    return { payment, rows, totalInterest: 0, totalPaid: 0, totalPmi: 0 };
  }
  let balance = principal;
  let totalInterest = 0;
  let totalPaid = 0;
  let totalPmi = 0;
  for (let period = 1; period <= periods && balance > 0.005; period += 1) {
    const interest = balance * periodicRate;
    const scheduled = Math.min(payment + Math.max(0, extraPayment), balance + interest);
    const pmi = balance > pmiUntilBalance ? pmiPerPeriod : 0;
    const principalPaid = scheduled - interest;
    balance = Math.max(0, balance - principalPaid);
    totalInterest += interest;
    totalPaid += scheduled;
    totalPmi += pmi;
    rows.push({ period, payment: scheduled, principal: principalPaid, interest, pmi, balance });
  }
  return { payment, rows, totalInterest, totalPaid, totalPmi };
}

export interface YearlyAmortizationRow {
  balance: number;
  interest: number;
  pmi: number;
  principal: number;
  year: number;
}

/** Totals a payment schedule by loan year. */
export function summarizeByYear(rows: readonly AmortizationRow[], perYear: number) {
  const years: YearlyAmortizationRow[] = [];
  for (const row of rows) {
    const year = Math.ceil(row.period / perYear);
    let summary = years.at(-1);
    if (summary?.year !== year) {
      summary = { year, principal: 0, interest: 0, pmi: 0, balance: 0 };
      years.push(summary);
    }
    summary.principal += row.principal;
    summary.interest += row.interest;
    summary.pmi += row.pmi;
    summary.balance = row.balance;
  }
  return years;
}

/** The date of a payment, counting from the first payment's date. */
export function paymentDate(firstPayment: Date, period: number, frequency: PaymentFrequency) {
  const date = new Date(firstPayment);
  if (frequency === "monthly") {
    const day = date.getDate();
    date.setDate(1);
    date.setMonth(date.getMonth() + period - 1);
    const daysInMonth = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
    date.setDate(Math.min(day, daysInMonth));
    return date;
  }
  date.setDate(date.getDate() + (period - 1) * (frequency === "biweekly" ? 14 : 7));
  return date;
}
