import type * as React from "react";

import { cacheLife } from "next/cache";
import { connection } from "next/server";

import type { SudokuLabels } from "./types";

import { SudokuGame } from "./sudoku-game";

interface SudokuGameLoaderProps {
  readonly labels: SudokuLabels;
  readonly locale: string;
}

export async function SudokuGameLoader({
  labels,
  locale,
}: SudokuGameLoaderProps): Promise<React.JSX.Element> {
  await connection();
  const date = new Date().toISOString().slice(0, 10);
  const puzzles = await getDailyPuzzles(date);
  return <SudokuGame labels={labels} locale={locale} puzzles={puzzles} />;
}

async function getDailyPuzzles(date: string) {
  "use cache";
  cacheLife("days");
  const { createDailyPuzzle } = await import("./sudoku");
  return {
    easy: createDailyPuzzle(date, "easy"),
    medium: createDailyPuzzle(date, "medium"),
    hard: createDailyPuzzle(date, "hard"),
  };
}
