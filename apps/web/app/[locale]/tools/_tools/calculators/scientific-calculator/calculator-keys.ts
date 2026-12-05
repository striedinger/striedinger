import type { ScientificCalculatorMessageKey } from "./scientific-calculator-messages";

export type CalculatorAction =
  | "toggle-second"
  | "toggle-angle"
  | "memory-clear"
  | "memory-recall"
  | "memory-add"
  | "memory-subtract"
  | "clear"
  | "delete"
  | "evaluate"
  | "random";

export type CalculatorKeyTone = "digit" | "operator" | "function" | "control" | "accent";

/** A keypad key: text it inserts, or an action, with an accessible name when its label is a symbol. */
export interface CalculatorKey {
  action?: CalculatorAction;
  ariaLabel?: ScientificCalculatorMessageKey;
  id: string;
  insert?: string;
  label: string;
  tone: CalculatorKeyTone;
  wide?: boolean;
}

function insertKey(
  id: string,
  label: string,
  insert: string,
  tone: CalculatorKeyTone,
  ariaLabel?: ScientificCalculatorMessageKey,
): CalculatorKey {
  return { id, label, insert, tone, ...(ariaLabel ? { ariaLabel } : {}) };
}

function functionKey(
  label: string,
  insert: string,
  ariaLabel: ScientificCalculatorMessageKey,
): CalculatorKey {
  return insertKey(insert, label, insert, "function", ariaLabel);
}

/** The functions whose keys change with the 2nd key, as [first, second] pairs. */
const trigonometryPairs: readonly (readonly [CalculatorKey, CalculatorKey])[] = [
  [functionKey("sin", "sin(", "Sine"), functionKey("sin⁻¹", "asin(", "Inverse sine")],
  [functionKey("cos", "cos(", "Cosine"), functionKey("cos⁻¹", "acos(", "Inverse cosine")],
  [functionKey("tan", "tan(", "Tangent"), functionKey("tan⁻¹", "atan(", "Inverse tangent")],
  [
    functionKey("sinh", "sinh(", "Hyperbolic sine"),
    functionKey("sinh⁻¹", "asinh(", "Inverse hyperbolic sine"),
  ],
  [
    functionKey("cosh", "cosh(", "Hyperbolic cosine"),
    functionKey("cosh⁻¹", "acosh(", "Inverse hyperbolic cosine"),
  ],
  [
    functionKey("tanh", "tanh(", "Hyperbolic tangent"),
    functionKey("tanh⁻¹", "atanh(", "Inverse hyperbolic tangent"),
  ],
];

const logarithmPairs: readonly (readonly [CalculatorKey, CalculatorKey])[] = [
  [functionKey("ln", "ln(", "Natural logarithm"), functionKey("eˣ", "e^(", "e to the power of")],
  [
    functionKey("log", "log(", "Common logarithm"),
    functionKey("10ˣ", "10^(", "Ten to the power of"),
  ],
  [
    functionKey("log₂", "log2(", "Binary logarithm"),
    functionKey("2ˣ", "2^(", "Two to the power of"),
  ],
  [functionKey("√", "√(", "Square root"), functionKey("∛", "∛(", "Cube root")],
  [functionKey("x²", "^2", "Square"), functionKey("x³", "^3", "Cube")],
  [functionKey("xʸ", "^", "Power"), functionKey("ʸ√x", "^(1÷", "Root")],
];

function pickLayer(pairs: readonly (readonly [CalculatorKey, CalculatorKey])[], isSecond: boolean) {
  return pairs.map(function pickKey([first, second]) {
    return isSecond ? second : first;
  });
}

/** The scientific keys in rows of six, for the first or second function layer. */
export function getScientificKeys(isSecond: boolean): readonly CalculatorKey[] {
  return [
    {
      id: "second",
      label: "2nd",
      action: "toggle-second",
      tone: "control",
      ariaLabel: "Second functions",
    },
    { id: "angle", label: "", action: "toggle-angle", tone: "control" },
    { id: "mc", label: "MC", action: "memory-clear", tone: "control", ariaLabel: "Memory clear" },
    { id: "mr", label: "MR", action: "memory-recall", tone: "control", ariaLabel: "Memory recall" },
    { id: "m-plus", label: "M+", action: "memory-add", tone: "control", ariaLabel: "Memory add" },
    {
      id: "m-minus",
      label: "M−",
      action: "memory-subtract",
      tone: "control",
      ariaLabel: "Memory subtract",
    },
    insertKey("open", "(", "(", "function", "Open parenthesis"),
    insertKey("close", ")", ")", "function", "Close parenthesis"),
    insertKey("percent", "%", "%", "function", "Percent"),
    insertKey("mod", "mod", " mod ", "function", "Modulo"),
    insertKey("pi", "π", "π", "function", "Pi"),
    insertKey("e", "e", "e", "function", "Euler's number"),
    ...pickLayer(trigonometryPairs, isSecond),
    ...pickLayer(logarithmPairs, isSecond),
    insertKey("factorial", "n!", "!", "function", "Factorial"),
    insertKey("reciprocal", "1/x", "^(−1)", "function", "Reciprocal"),
    insertKey("abs", "|x|", "abs(", "function", "Absolute value"),
    insertKey("exp", "EE", "E", "function", "Times ten to the power of"),
    insertKey("ans", "Ans", "Ans", "function", "Previous answer"),
    { id: "random", label: "Rand", action: "random", tone: "function", ariaLabel: "Random number" },
  ];
}

/** The basic keypad in rows of four. */
export const basicKeys: readonly CalculatorKey[] = [
  { id: "clear", label: "AC", action: "clear", tone: "control", ariaLabel: "Clear all" },
  { id: "delete", label: "⌫", action: "delete", tone: "control", ariaLabel: "Delete" },
  insertKey("minus-sign", "(−)", "−", "control", "Minus"),
  insertKey("divide", "÷", "÷", "operator", "Divide"),
  insertKey("7", "7", "7", "digit"),
  insertKey("8", "8", "8", "digit"),
  insertKey("9", "9", "9", "digit"),
  insertKey("multiply", "×", "×", "operator", "Multiply"),
  insertKey("4", "4", "4", "digit"),
  insertKey("5", "5", "5", "digit"),
  insertKey("6", "6", "6", "digit"),
  insertKey("subtract", "−", "−", "operator", "Minus"),
  insertKey("1", "1", "1", "digit"),
  insertKey("2", "2", "2", "digit"),
  insertKey("3", "3", "3", "digit"),
  insertKey("add", "+", "+", "operator", "Plus"),
  { ...insertKey("0", "0", "0", "digit"), wide: true },
  insertKey("point", ".", ".", "digit", "Decimal point"),
  { id: "equals", label: "=", action: "evaluate", tone: "accent", ariaLabel: "Equals" },
];
