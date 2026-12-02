export const poundKilograms = 0.453_592_37;
export const inchCentimeters = 2.54;
export const mileKilometers = 1.609_344;

/** Body mass index: weight in kilograms over height in meters squared. */
export function bodyMassIndex(weightKg: number, heightCm: number) {
  if (!(weightKg > 0) || !(heightCm > 0)) return Number.NaN;
  return weightKg / (heightCm / 100) ** 2;
}

export type BmiCategory =
  | "underweight"
  | "healthy"
  | "overweight"
  | "obesity-1"
  | "obesity-2"
  | "obesity-3";

/** The WHO adult category for a BMI. */
export function bmiCategory(bmi: number): BmiCategory {
  if (bmi < 18.5) return "underweight";
  if (bmi < 25) return "healthy";
  if (bmi < 30) return "overweight";
  if (bmi < 35) return "obesity-1";
  if (bmi < 40) return "obesity-2";
  return "obesity-3";
}

/** The weights, in kilograms, that give a BMI from 18.5 to 24.9 at a height. */
export function healthyWeightRange(heightCm: number) {
  const meters = heightCm / 100;
  return { minimum: 18.5 * meters ** 2, maximum: 24.9 * meters ** 2 };
}

export type Sex = "female" | "male";

/** Basal metabolic rate in kcal per day by the Mifflin–St Jeor equation. */
export function basalMetabolicRate(sex: Sex, weightKg: number, heightCm: number, age: number) {
  return 10 * weightKg + 6.25 * heightCm - 5 * age + (sex === "male" ? 5 : -161);
}

/** Activity multipliers that turn BMR into total daily energy expenditure. */
export const activityFactors = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  "very-active": 1.9,
} as const;

export type ActivityLevel = keyof typeof activityFactors;

/** Roughly how many kilocalories a kilogram of body fat stores. */
const kilocaloriesPerKilogram = 7700;

/** Daily calories that change weight by `kilogramsPerWeek` (negative to lose). */
export function caloriesForGoal(maintenance: number, kilogramsPerWeek: number) {
  return maintenance + (kilogramsPerWeek * kilocaloriesPerKilogram) / 7;
}

export const macroSplits = {
  balanced: { protein: 30, carbs: 40, fat: 30 },
  "low-carb": { protein: 35, carbs: 25, fat: 40 },
  "high-protein": { protein: 40, carbs: 35, fat: 25 },
  "low-fat": { protein: 25, carbs: 55, fat: 20 },
} as const;

export type MacroSplit = keyof typeof macroSplits;

/** Grams of protein, carbohydrate (4 kcal/g each), and fat (9 kcal/g) for a calorie target. */
export function macroGrams(calories: number, split: MacroSplit) {
  const shares = macroSplits[split];
  return {
    protein: (calories * shares.protein) / 100 / 4,
    carbs: (calories * shares.carbs) / 100 / 4,
    fat: (calories * shares.fat) / 100 / 9,
  };
}

/** Parses `h:mm:ss`, `mm:ss`, or plain seconds into seconds. */
export function parseDuration(text: string) {
  const parts = text.trim().split(":");
  if (
    parts.length > 3 ||
    parts.some(function isInvalid(part) {
      return !/^\d+(?:\.\d+)?$/.test(part.trim());
    })
  ) {
    return Number.NaN;
  }
  return parts.reduce(function addPart(total, part) {
    return total * 60 + Number(part);
  }, 0);
}

/** Formats seconds as `h:mm:ss`, or `m:ss` under an hour. */
export function formatDuration(totalSeconds: number) {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return "—";
  const rounded = Math.round(totalSeconds);
  const hours = Math.floor(rounded / 3600);
  const minutes = Math.floor((rounded % 3600) / 60);
  const seconds = String(rounded % 60).padStart(2, "0");
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}`
    : `${minutes}:${seconds}`;
}

/** Predicts a race time at another distance from a recent result (Riegel, exponent 1.06). */
export function predictRaceTime(seconds: number, distance: number, targetDistance: number) {
  return seconds * (targetDistance / distance) ** 1.06;
}

/** Cumulative times at each whole distance unit at an even pace, ending at the full distance. */
export function evenSplits(distance: number, paceSeconds: number, maxSplits = 200) {
  const splits: { distance: number; time: number }[] = [];
  for (let mark = 1; mark < distance && splits.length < maxSplits; mark += 1) {
    splits.push({ distance: mark, time: mark * paceSeconds });
  }
  if (distance > 0) splits.push({ distance, time: distance * paceSeconds });
  return splits;
}
