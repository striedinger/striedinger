export type SudokuDifficulty = "easy" | "medium" | "hard";

export interface SudokuPuzzle {
  readonly difficulty: SudokuDifficulty;
  readonly date: string;
  readonly puzzle: readonly number[];
  readonly solution: readonly number[];
}

export interface SudokuLabels {
  readonly cellEmpty: string;
  readonly cellValue: string;
  readonly cancel: string;
  readonly chooseDifficulty: string;
  readonly completed: string;
  readonly date: string;
  readonly description: string;
  readonly difficulty: Readonly<Record<SudokuDifficulty, string>>;
  readonly erase: string;
  readonly numberPad: string;
  readonly puzzle: string;
  readonly restart: string;
  readonly restartConfirm: string;
  readonly restartDescription: string;
  readonly restartTitle: string;
  readonly score: string;
  readonly scoreInputs: string;
  readonly share: string;
  readonly shareDownloaded: string;
  readonly shareError: string;
  readonly shared: string;
  readonly sharing: string;
  readonly start: string;
  readonly startPrompt: string;
  readonly time: string;
  readonly title: string;
}
