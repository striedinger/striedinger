export type AngleUnit = "deg" | "rad";

export type EvaluationResult =
  | { ok: true; value: number }
  | { ok: false; error: "syntax" | "math" };

interface EvaluationContext {
  angleUnit: AngleUnit;
  /** The previous answer, read by `Ans`. */
  answer: number;
}

type Token =
  | { kind: "number"; value: number }
  | { kind: "name"; name: string }
  | { kind: "operator"; operator: string };

class ExpressionError extends Error {
  readonly reason: "syntax" | "math";

  constructor(reason: "syntax" | "math") {
    super(reason);
    this.reason = reason;
  }
}

const functionNames = [
  "asinh",
  "acosh",
  "atanh",
  "asin",
  "acos",
  "atan",
  "sinh",
  "cosh",
  "tanh",
  "sin",
  "cos",
  "tan",
  "log2",
  "log",
  "ln",
  "sqrt",
  "cbrt",
  "abs",
  "exp",
] as const;

type FunctionName = (typeof functionNames)[number];

const constantNames = ["pi", "Ans", "ans", "e"] as const;

const operatorNames = ["mod"] as const;

const knownNames = [...functionNames, ...constantNames, ...operatorNames].toSorted(
  function longestFirst(a, b) {
    return b.length - a.length;
  },
);

const operatorAliases: Readonly<Record<string, string>> = {
  "×": "*",
  "·": "*",
  "÷": "/",
  "−": "-",
  "–": "-",
};

const numberPattern = /^(?:\d+\.?\d*|\.\d+)(?:E[+-]?\d+)?/;

function tokenize(expression: string) {
  const tokens: Token[] = [];
  let index = 0;
  while (index < expression.length) {
    const rest = expression.slice(index);
    const character = rest.charAt(0);
    if (/\s/.test(character)) {
      index += 1;
      continue;
    }
    const numberMatch = numberPattern.exec(rest);
    if (numberMatch) {
      tokens.push({ kind: "number", value: Number(numberMatch[0]) });
      index += numberMatch[0].length;
      continue;
    }
    if (character === "π") {
      tokens.push({ kind: "name", name: "pi" });
      index += 1;
      continue;
    }
    if (character === "√" || character === "∛") {
      tokens.push({ kind: "name", name: character === "√" ? "sqrt" : "cbrt" });
      index += 1;
      continue;
    }
    if (/[a-z]/i.test(character)) {
      const name = knownNames.find(function matchesAtIndex(candidate) {
        return rest.startsWith(candidate);
      });
      if (!name) throw new ExpressionError("syntax");
      tokens.push({ kind: "name", name: name === "ans" ? "Ans" : name });
      index += name.length;
      continue;
    }
    const operator = operatorAliases[character] ?? character;
    if (!"+-*/^!%()".includes(operator)) throw new ExpressionError("syntax");
    tokens.push({ kind: "operator", operator });
    index += 1;
  }
  return tokens;
}

function factorial(value: number) {
  if (Number.isInteger(value)) {
    if (value < 0) throw new ExpressionError("math");
    let product = 1;
    for (let factor = 2; factor <= value && Number.isFinite(product); factor += 1) {
      product *= factor;
    }
    return product;
  }
  return gamma(value + 1);
}

const lanczosCoefficients = [
  0.999_999_999_999_809_9, 676.520_368_121_885_1, -1259.139_216_722_402_8, 771.323_428_777_653_1,
  -176.615_029_162_140_6, 12.507_343_278_686_905, -0.138_571_095_265_720_12,
  9.984_369_578_019_572e-6, 1.505_632_735_149_311_6e-7,
];

/** The gamma function by the Lanczos approximation, so `x!` works for non-integers. */
function gamma(value: number): number {
  if (value < 0.5) return Math.PI / (Math.sin(Math.PI * value) * gamma(1 - value));
  const shifted = value - 1;
  let sum = lanczosCoefficients[0] ?? 1;
  for (let index = 1; index < lanczosCoefficients.length; index += 1) {
    sum += (lanczosCoefficients[index] ?? 0) / (shifted + index);
  }
  const t = shifted + 7.5;
  return Math.sqrt(2 * Math.PI) * t ** (shifted + 0.5) * Math.exp(-t) * sum;
}

function isMultipleOf(value: number, step: number) {
  const quotient = value / step;
  return Math.abs(quotient - Math.round(quotient)) < 1e-12;
}

/** Trigonometry of multiples of π lands a rounding error away from zero; calculators show 0. */
function snapToZero(value: number) {
  return Math.abs(value) < 1e-15 ? 0 : value;
}

function applyFunction(name: FunctionName, argument: number, angleUnit: AngleUnit) {
  const toRadians = angleUnit === "deg" ? Math.PI / 180 : 1;
  const fromRadians = angleUnit === "deg" ? 180 / Math.PI : 1;
  switch (name) {
    case "sin":
      if (angleUnit === "deg" && isMultipleOf(argument, 180)) return 0;
      return snapToZero(Math.sin(argument * toRadians));
    case "cos":
      if (angleUnit === "deg" && isMultipleOf(argument - 90, 180)) return 0;
      return snapToZero(Math.cos(argument * toRadians));
    case "tan":
      if (angleUnit === "deg" && isMultipleOf(argument, 180)) return 0;
      if (angleUnit === "deg" && isMultipleOf(argument - 90, 180)) {
        throw new ExpressionError("math");
      }
      return snapToZero(Math.tan(argument * toRadians));
    case "asin":
      return Math.asin(argument) * fromRadians;
    case "acos":
      return Math.acos(argument) * fromRadians;
    case "atan":
      return Math.atan(argument) * fromRadians;
    case "sinh":
      return Math.sinh(argument);
    case "cosh":
      return Math.cosh(argument);
    case "tanh":
      return Math.tanh(argument);
    case "asinh":
      return Math.asinh(argument);
    case "acosh":
      return Math.acosh(argument);
    case "atanh":
      return Math.atanh(argument);
    case "ln":
      return Math.log(argument);
    case "log":
      return Math.log10(argument);
    case "log2":
      return Math.log2(argument);
    case "sqrt":
      return Math.sqrt(argument);
    case "cbrt":
      return Math.cbrt(argument);
    case "abs":
      return Math.abs(argument);
    case "exp":
      return Math.exp(argument);
  }
}

interface Term {
  /** Set when the term is a bare percentage such as `10%`, holding 10. */
  percent?: number;
  value: number;
}

class Parser {
  private position = 0;

  private readonly tokens: readonly Token[];

  private readonly context: EvaluationContext;

  constructor(tokens: readonly Token[], context: EvaluationContext) {
    this.tokens = tokens;
    this.context = context;
  }

  parse() {
    if (this.tokens.length === 0) throw new ExpressionError("syntax");
    const value = this.parseAdditive();
    if (this.position < this.tokens.length) throw new ExpressionError("syntax");
    return value;
  }

  private peek() {
    return this.tokens[this.position];
  }

  private peekOperator(operator: string) {
    const token = this.peek();
    return token?.kind === "operator" && token.operator === operator;
  }

  private parseAdditive(): number {
    let value = this.parseMultiplicative().value;
    while (this.peekOperator("+") || this.peekOperator("-")) {
      const isAddition = this.peekOperator("+");
      this.position += 1;
      const term = this.parseMultiplicative();
      const amount = term.percent === undefined ? term.value : (value * term.percent) / 100;
      value = isAddition ? value + amount : value - amount;
    }
    return value;
  }

  private peekName(name: string) {
    const token = this.peek();
    return token?.kind === "name" && token.name === name;
  }

  private startsOperand() {
    const token = this.peek();
    if (!token || this.peekName("mod")) return false;
    return token.kind !== "operator" || token.operator === "(";
  }

  private parseMultiplicative(): Term {
    let term = this.parseUnary();
    for (;;) {
      if (this.peekOperator("*") || this.peekOperator("/")) {
        const isDivision = this.peekOperator("/");
        this.position += 1;
        const right = this.parseUnary().value;
        if (isDivision && right === 0) throw new ExpressionError("math");
        term = { value: isDivision ? term.value / right : term.value * right };
      } else if (this.peekName("mod")) {
        this.position += 1;
        const divisor = this.parseUnary().value;
        if (divisor === 0) throw new ExpressionError("math");
        term = { value: term.value - divisor * Math.floor(term.value / divisor) };
      } else if (this.startsOperand()) {
        term = { value: term.value * this.parseUnary().value };
      } else {
        return term;
      }
    }
  }

  private parseUnary(): Term {
    if (this.peekOperator("-")) {
      this.position += 1;
      const term = this.parseUnary();
      return term.percent === undefined
        ? { value: -term.value }
        : { value: -term.value, percent: -term.percent };
    }
    if (this.peekOperator("+")) {
      this.position += 1;
      return this.parseUnary();
    }
    return this.parsePower();
  }

  private parsePower(): Term {
    const base = this.parsePostfix();
    if (!this.peekOperator("^")) return base;
    this.position += 1;
    const exponent = this.parseUnary().value;
    return { value: base.value ** exponent };
  }

  private parsePostfix(): Term {
    let term: Term = { value: this.parsePrimary() };
    for (;;) {
      if (this.peekOperator("!")) {
        this.position += 1;
        term = { value: factorial(term.value) };
      } else if (this.peekOperator("%")) {
        this.position += 1;
        term = { value: term.value / 100, percent: term.value };
      } else {
        return term;
      }
    }
  }

  private parsePrimary(): number {
    const token = this.peek();
    if (!token) throw new ExpressionError("syntax");
    this.position += 1;
    if (token.kind === "number") return token.value;
    if (token.kind === "operator") {
      if (token.operator !== "(") throw new ExpressionError("syntax");
      const value = this.parseAdditive();
      if (this.peekOperator(")")) this.position += 1;
      else if (this.position < this.tokens.length) throw new ExpressionError("syntax");
      return value;
    }
    switch (token.name) {
      case "pi":
        return Math.PI;
      case "e":
        return Math.E;
      case "Ans":
        return this.context.answer;
      default: {
        const argument = this.peekOperator("(") ? this.parsePrimary() : this.parseUnary().value;
        return applyFunction(token.name as FunctionName, argument, this.context.angleUnit);
      }
    }
  }
}

/** Rounds away binary floating-point noise, such as 0.1 + 0.2 → 0.3. */
function cleanResult(value: number) {
  if (value === 0) return 0;
  return Number(value.toPrecision(15));
}

/**
 * Evaluates a calculator expression with standard precedence, implicit multiplication,
 * postfix `!` and `%`, floored `mod`, functions, constants, and `Ans`, without `eval`. Unclosed parentheses
 * at the end are closed automatically, as on a handheld calculator.
 */
export function evaluateExpression(
  expression: string,
  context: EvaluationContext,
): EvaluationResult {
  try {
    const value = new Parser(tokenize(expression), context).parse();
    if (!Number.isFinite(value)) return { ok: false, error: "math" };
    return { ok: true, value: cleanResult(value) };
  } catch (error) {
    if (error instanceof ExpressionError) return { ok: false, error: error.reason };
    throw error;
  }
}
