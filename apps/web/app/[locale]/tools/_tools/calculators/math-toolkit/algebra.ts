/** Real nth root, so odd roots of negative numbers stay real. */
export function nthRoot(value: number, degree: number) {
  if (degree === 0) return Number.NaN;
  if (value < 0) {
    return Number.isInteger(degree) && Math.abs(degree) % 2 === 1
      ? -((-value) ** (1 / degree))
      : Number.NaN;
  }
  const root = value ** (1 / degree);
  const rounded = Math.round(root);
  return rounded ** degree === value ? rounded : root;
}

/** Raises an integer to a non-negative integer power exactly, when the result stays small. */
export function exactIntegerPower(base: number, exponent: number, maxDigits = 10_000) {
  if (!Number.isSafeInteger(base) || !Number.isSafeInteger(exponent) || exponent < 0) return null;
  const estimatedDigits = base === 0 ? 1 : exponent * Math.log10(Math.abs(base));
  if (estimatedDigits > maxDigits) return null;
  return BigInt(base) ** BigInt(exponent);
}

/** The logarithm of `value` in any positive base other than 1. */
export function logarithm(value: number, base: number) {
  if (value <= 0 || base <= 0 || base === 1) return Number.NaN;
  if (base === 10) return Math.log10(value);
  if (base === 2) return Math.log2(value);
  return Math.log(value) / Math.log(base);
}

/** The three common conventions for division with remainder, including negative operands. */
export function divisionRemainders(dividend: number, divisor: number) {
  if (divisor === 0) return null;
  const truncatedQuotient = Math.trunc(dividend / divisor);
  const flooredQuotient = Math.floor(dividend / divisor);
  const remainder = dividend - divisor * truncatedQuotient;
  const modulo = dividend - divisor * flooredQuotient;
  const euclidean = modulo < 0 ? modulo + Math.abs(divisor) : modulo;
  return { truncatedQuotient, flooredQuotient, remainder, modulo, euclidean };
}

export type QuadraticSolution =
  | { kind: "all" }
  | { kind: "none" }
  | { kind: "linear"; root: number }
  | {
      discriminant: number;
      kind: "real";
      roots: readonly [number, number];
      vertex: readonly [number, number];
    }
  | {
      discriminant: number;
      kind: "complex";
      real: number;
      imaginary: number;
      vertex: readonly [number, number];
    };

/** Solves ax² + bx + c = 0 over the complex numbers, with the parabola's vertex. */
export function solveQuadratic(a: number, b: number, c: number): QuadraticSolution {
  if (a === 0) {
    if (b === 0) return { kind: c === 0 ? "all" : "none" };
    return { kind: "linear", root: -c / b };
  }
  const discriminant = b * b - 4 * a * c;
  const vertexX = -b / (2 * a);
  const vertex = [vertexX, a * vertexX * vertexX + b * vertexX + c] as const;
  if (discriminant >= 0) {
    const sqrtDiscriminant = Math.sqrt(discriminant);
    const q = -0.5 * (b + Math.sign(b || 1) * sqrtDiscriminant);
    const first = q / a;
    const second = q === 0 ? 0 : c / q;
    const roots = (first <= second ? [first, second] : [second, first]) as [number, number];
    return { kind: "real", discriminant, roots, vertex };
  }
  return {
    kind: "complex",
    discriminant,
    real: vertexX,
    imaginary: Math.sqrt(-discriminant) / (2 * Math.abs(a)),
    vertex,
  };
}
