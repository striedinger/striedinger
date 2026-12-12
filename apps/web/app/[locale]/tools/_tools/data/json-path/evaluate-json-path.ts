import type { JsonValue } from "../../../../json/types";

import { isJsonArray } from "../../../../json/types";
import { countCodePoints } from "../shared/count-code-points";

type Selector =
  | { readonly type: "filter"; readonly expression: Expression }
  | { readonly type: "index"; readonly index: number }
  | { readonly type: "name"; readonly name: string }
  | {
      readonly type: "slice";
      readonly end: number | undefined;
      readonly start: number | undefined;
      readonly step: number | undefined;
    }
  | { readonly type: "wildcard" };

type Segment =
  | { readonly type: "child" | "descendant"; readonly selectors: readonly Selector[] }
  | { readonly type: "function"; readonly name: PathFunctionName };

interface Query {
  readonly root: "$" | "@";
  readonly segments: readonly Segment[];
}

const comparisonOperators = ["==", "!=", "<=", ">=", "=~", "<", ">"] as const;
type ComparisonOperator = (typeof comparisonOperators)[number];

type Expression =
  | { readonly type: "and" | "or"; readonly left: Expression; readonly right: Expression }
  | { readonly type: "call"; readonly name: string; readonly args: readonly Expression[] }
  | {
      readonly type: "compare";
      readonly operator: ComparisonOperator;
      readonly left: Expression;
      readonly right: Expression;
    }
  | { readonly type: "literal"; readonly value: JsonValue }
  | { readonly type: "not"; readonly operand: Expression }
  | { readonly type: "query"; readonly query: Query }
  | { readonly type: "regex"; readonly pattern: string; readonly flags: string };

const pathFunctionNames = ["length", "min", "max", "avg", "sum", "keys"] as const;
type PathFunctionName = (typeof pathFunctionNames)[number];

export class JsonPathSyntaxError extends Error {
  readonly position: number;

  constructor(position: number) {
    super(`Invalid JSONPath at position ${position}`);
    this.name = "JsonPathSyntaxError";
    this.position = position;
  }
}

interface JsonPathMatch {
  readonly path: ReadonlyArray<number | string>;
  readonly value: JsonValue;
}

export interface JsonPathResult {
  readonly matches: readonly JsonPathMatch[];
  readonly truncated: boolean;
}

const maximumMatches = 10_000;

export function evaluateJsonPath(document: JsonValue, path: string): JsonPathResult {
  const query = new JsonPathParser(path).parseRootQuery();
  let truncated = false;
  const context = {
    root: document,
    truncate() {
      truncated = true;
    },
  };
  const matches = runQuery(query, { value: document, path: [] }, context);
  return { matches: matches.slice(0, maximumMatches), truncated };
}

class JsonPathParser {
  private position = 0;
  private readonly source: string;

  constructor(source: string) {
    this.source = source;
  }

  parseRootQuery(): Query {
    this.skipWhitespace();
    let query: Query;
    if (this.peek() === "$") {
      query = this.parseQuery();
    } else if (this.peek() === "." || this.peek() === "[") {
      query = { root: "$", segments: this.parseSegments() };
    } else {
      throw new JsonPathSyntaxError(this.position);
    }
    this.skipWhitespace();
    if (this.position < this.source.length) throw new JsonPathSyntaxError(this.position);
    return query;
  }

  private peek(offset = 0) {
    return this.source.charAt(this.position + offset);
  }

  private skipWhitespace() {
    while (/\s/u.test(this.peek()) && this.position < this.source.length) this.position += 1;
  }

  private expect(text: string) {
    if (!this.source.startsWith(text, this.position)) throw new JsonPathSyntaxError(this.position);
    this.position += text.length;
  }

  private parseQuery(): Query {
    const root = this.peek();
    if (root !== "$" && root !== "@") throw new JsonPathSyntaxError(this.position);
    this.position += 1;
    return { root, segments: this.parseSegments() };
  }

  private parseSegments(): Segment[] {
    const segments: Segment[] = [];
    for (;;) {
      const start = this.position;
      this.skipWhitespace();
      if (this.source.startsWith("..", this.position)) {
        this.position += 2;
        if (this.peek() === "[") {
          segments.push({ type: "descendant", selectors: this.parseBracket() });
        } else if (this.peek() === "*") {
          this.position += 1;
          segments.push({ type: "descendant", selectors: [{ type: "wildcard" }] });
        } else {
          segments.push({
            type: "descendant",
            selectors: [{ type: "name", name: this.parseName() }],
          });
        }
      } else if (this.peek() === ".") {
        this.position += 1;
        if (this.peek() === "*") {
          this.position += 1;
          segments.push({ type: "child", selectors: [{ type: "wildcard" }] });
          continue;
        }
        const name = this.parseName();
        if (this.source.startsWith("()", this.position) && isPathFunctionName(name)) {
          this.position += 2;
          segments.push({ type: "function", name });
        } else {
          segments.push({ type: "child", selectors: [{ type: "name", name }] });
        }
      } else if (this.peek() === "[") {
        segments.push({ type: "child", selectors: this.parseBracket() });
      } else {
        this.position = start;
        return segments;
      }
    }
  }

  private parseName() {
    const match = /^[\w$\u0080-￿-]+/u.exec(this.source.slice(this.position));
    if (!match) throw new JsonPathSyntaxError(this.position);
    this.position += match[0].length;
    return match[0];
  }

  private parseBracket(): Selector[] {
    this.expect("[");
    const selectors: Selector[] = [];
    for (;;) {
      this.skipWhitespace();
      selectors.push(this.parseSelector());
      this.skipWhitespace();
      if (this.peek() === ",") {
        this.position += 1;
        continue;
      }
      this.expect("]");
      return selectors;
    }
  }

  private parseSelector(): Selector {
    const character = this.peek();
    if (character === "*") {
      this.position += 1;
      return { type: "wildcard" };
    }
    if (character === "'" || character === '"') return { type: "name", name: this.parseString() };
    if (character === "?") {
      this.position += 1;
      this.skipWhitespace();
      return { type: "filter", expression: this.parseExpression() };
    }
    const start = this.parseOptionalInteger();
    this.skipWhitespace();
    if (this.peek() !== ":") {
      if (start === undefined) throw new JsonPathSyntaxError(this.position);
      return { type: "index", index: start };
    }
    this.position += 1;
    this.skipWhitespace();
    const end = this.parseOptionalInteger();
    this.skipWhitespace();
    let step: number | undefined;
    if (this.peek() === ":") {
      this.position += 1;
      this.skipWhitespace();
      step = this.parseOptionalInteger();
    }
    return { type: "slice", start, end, step };
  }

  private parseOptionalInteger(): number | undefined {
    const match = /^-?\d+/u.exec(this.source.slice(this.position));
    if (!match) return undefined;
    this.position += match[0].length;
    return Number(match[0]);
  }

  private parseString() {
    const quote = this.peek();
    let index = this.position + 1;
    let raw = "";
    while (index < this.source.length && this.source.charAt(index) !== quote) {
      const character = this.source.charAt(index);
      if (character === "\\") {
        const escaped = this.source.charAt(index + 1);
        raw += escaped === quote ? quote : `\\${escaped}`;
        index += 2;
        continue;
      }
      raw += character === '"' ? '\\"' : character;
      index += 1;
    }
    if (index >= this.source.length) throw new JsonPathSyntaxError(this.position);
    try {
      const value: unknown = JSON.parse(`"${raw}"`);
      if (typeof value !== "string") throw new JsonPathSyntaxError(this.position);
      this.position = index + 1;
      return value;
    } catch {
      throw new JsonPathSyntaxError(this.position);
    }
  }

  private parseExpression(): Expression {
    let left = this.parseAnd();
    for (;;) {
      this.skipWhitespace();
      if (!this.source.startsWith("||", this.position)) return left;
      this.position += 2;
      left = { type: "or", left, right: this.parseAnd() };
    }
  }

  private parseAnd(): Expression {
    let left = this.parseUnary();
    for (;;) {
      this.skipWhitespace();
      if (!this.source.startsWith("&&", this.position)) return left;
      this.position += 2;
      left = { type: "and", left, right: this.parseUnary() };
    }
  }

  private parseUnary(): Expression {
    this.skipWhitespace();
    if (this.peek() === "!" && this.peek(1) !== "=") {
      this.position += 1;
      return { type: "not", operand: this.parseUnary() };
    }
    return this.parseComparison();
  }

  private parseComparison(): Expression {
    const left = this.parsePrimary();
    this.skipWhitespace();
    let operator: ComparisonOperator | undefined;
    for (const candidate of comparisonOperators) {
      if (this.source.startsWith(candidate, this.position)) {
        operator = candidate;
        break;
      }
    }
    if (!operator) return left;
    this.position += operator.length;
    this.skipWhitespace();
    const right =
      operator === "=~" && this.peek() === "/" ? this.parseRegex() : this.parsePrimary();
    return { type: "compare", operator, left, right };
  }

  private parseRegex(): Expression {
    const start = this.position;
    let index = this.position + 1;
    let pattern = "";
    while (index < this.source.length && this.source.charAt(index) !== "/") {
      if (this.source.charAt(index) === "\\") {
        pattern += this.source.slice(index, index + 2);
        index += 2;
        continue;
      }
      pattern += this.source.charAt(index);
      index += 1;
    }
    if (index >= this.source.length) throw new JsonPathSyntaxError(start);
    this.position = index + 1;
    const flags = /^[gimsuy]*/u.exec(this.source.slice(this.position))?.[0] ?? "";
    this.position += flags.length;
    return { type: "regex", pattern, flags: flags.replace("g", "") };
  }

  private parsePrimary(): Expression {
    this.skipWhitespace();
    const character = this.peek();
    if (character === "(") {
      this.position += 1;
      const expression = this.parseExpression();
      this.skipWhitespace();
      this.expect(")");
      return expression;
    }
    if (character === "'" || character === '"')
      return { type: "literal", value: this.parseString() };
    if (character === "$" || character === "@") return { type: "query", query: this.parseQuery() };
    const rest = this.source.slice(this.position);
    const number = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/u.exec(rest);
    if (number) {
      this.position += number[0].length;
      return { type: "literal", value: Number(number[0]) };
    }
    const word = /^[a-z_]\w*/iu.exec(rest);
    if (!word) throw new JsonPathSyntaxError(this.position);
    this.position += word[0].length;
    if (word[0] === "true" || word[0] === "false") {
      return { type: "literal", value: word[0] === "true" };
    }
    if (word[0] === "null") return { type: "literal", value: null };
    this.skipWhitespace();
    this.expect("(");
    const args: Expression[] = [];
    this.skipWhitespace();
    if (this.peek() !== ")") {
      for (;;) {
        args.push(this.parseExpression());
        this.skipWhitespace();
        if (this.peek() !== ",") break;
        this.position += 1;
      }
    }
    this.skipWhitespace();
    this.expect(")");
    return { type: "call", name: word[0], args };
  }
}

function isPathFunctionName(name: string): name is PathFunctionName {
  return (pathFunctionNames as readonly string[]).includes(name);
}

interface EvaluationContext {
  readonly root: JsonValue;
  readonly truncate: () => void;
}

function runQuery<StartType extends JsonPathMatch>(
  query: Readonly<Query>,
  start: Readonly<StartType>,
  context: EvaluationContext,
): JsonPathMatch[] {
  let nodes: JsonPathMatch[] = [query.root === "$" ? { value: context.root, path: [] } : start];
  for (const segment of query.segments) {
    if (segment.type === "function") {
      nodes = nodes.flatMap(function applyFunction<NodeType extends JsonPathMatch>(
        node: Readonly<NodeType>,
      ) {
        const value = applyPathFunction(segment.name, node.value);
        return value === undefined ? [] : [{ value, path: [...node.path, `${segment.name}()`] }];
      });
      continue;
    }
    const next: JsonPathMatch[] = [];
    for (const node of nodes) {
      const targets = segment.type === "descendant" ? listDescendants(node) : [node];
      for (const target of targets) {
        for (const selector of segment.selectors) {
          applySelector(selector, target, context, next);
          if (next.length > maximumMatches) {
            context.truncate();
            break;
          }
        }
      }
    }
    nodes = next;
  }
  return nodes;
}

function listChildren<NodeType extends JsonPathMatch>(node: Readonly<NodeType>): JsonPathMatch[] {
  const { value } = node;
  if (isJsonArray(value)) {
    return value.map(function toMatch(item, index) {
      return { value: item, path: [...node.path, index] };
    });
  }
  if (value !== null && typeof value === "object") {
    return Object.entries(value).map(function toMatch([key, item]: readonly [string, JsonValue]) {
      return { value: item, path: [...node.path, key] };
    });
  }
  return [];
}

function listDescendants<NodeType extends JsonPathMatch>(node: Readonly<NodeType>) {
  const result: JsonPathMatch[] = [];
  const pending: JsonPathMatch[] = [node];
  for (let current = pending.pop(); current !== undefined; current = pending.pop()) {
    result.push(current);
    pending.push(...listChildren(current).toReversed());
  }
  return result;
}

function applySelector<NodeType extends JsonPathMatch>(
  selector: Readonly<Selector>,
  node: Readonly<NodeType>,
  context: Readonly<EvaluationContext>,
  output: Readonly<Pick<JsonPathMatch[], "push">>,
) {
  const { value } = node;
  switch (selector.type) {
    case "name":
      if (
        value !== null &&
        typeof value === "object" &&
        !isJsonArray(value) &&
        Object.hasOwn(value, selector.name)
      ) {
        output.push({ value: value[selector.name] ?? null, path: [...node.path, selector.name] });
      }
      return;
    case "wildcard":
      output.push(...listChildren(node));
      return;
    case "index": {
      if (!isJsonArray(value)) return;
      const index = selector.index < 0 ? value.length + selector.index : selector.index;
      const item = value[index];
      if (item !== undefined) output.push({ value: item, path: [...node.path, index] });
      return;
    }
    case "slice":
      if (isJsonArray(value)) {
        for (const index of sliceIndices(value.length, selector)) {
          output.push({ value: value[index] ?? null, path: [...node.path, index] });
        }
      }
      return;
    case "filter":
      for (const child of listChildren(node)) {
        if (isTruthy(evaluateExpression(selector.expression, child, context))) output.push(child);
      }
  }
}

function sliceIndices(
  length: number,
  {
    start,
    end,
    step = 1,
  }: {
    readonly end: number | undefined;
    readonly start: number | undefined;
    readonly step: number | undefined;
  },
) {
  const indices: number[] = [];
  if (step === 0) return indices;
  function normalize(index: number) {
    return index < 0 ? length + index : index;
  }
  if (step > 0) {
    const lower = Math.min(Math.max(normalize(start ?? 0), 0), length);
    const upper = Math.min(Math.max(normalize(end ?? length), 0), length);
    for (let index = lower; index < upper; index += step) indices.push(index);
  } else {
    const upper = Math.min(Math.max(normalize(start ?? length - 1), -1), length - 1);
    const lower = Math.min(Math.max(end === undefined ? -1 : normalize(end), -1), length - 1);
    for (let index = upper; index > lower; index += step) indices.push(index);
  }
  return indices;
}

type EvaluatedValue = JsonValue | NodeSet | undefined;

function evaluateExpression<CurrentType extends JsonPathMatch>(
  expression: Readonly<Expression>,
  current: Readonly<CurrentType>,
  context: Readonly<EvaluationContext>,
): EvaluatedValue {
  switch (expression.type) {
    case "literal":
      return expression.value;
    case "regex":
      return expression.pattern;
    case "query":
      return new NodeSet(runQuery(expression.query, current, context));
    case "not":
      return !isTruthy(evaluateExpression(expression.operand, current, context));
    case "and":
      return (
        isTruthy(evaluateExpression(expression.left, current, context)) &&
        isTruthy(evaluateExpression(expression.right, current, context))
      );
    case "or":
      return (
        isTruthy(evaluateExpression(expression.left, current, context)) ||
        isTruthy(evaluateExpression(expression.right, current, context))
      );
    case "compare":
      return compareValues(
        expression.operator,
        toSingleValue(evaluateExpression(expression.left, current, context)),
        expression.right.type === "regex"
          ? undefined
          : toSingleValue(evaluateExpression(expression.right, current, context)),
        expression.right.type === "regex" ? expression.right : undefined,
      );
    case "call":
      return callFunction(
        expression.name,
        expression.args.map(function evaluateArgument(argument) {
          return evaluateExpression(argument, current, context);
        }),
      );
    default:
      throw new RangeError("Unexpected type");
  }
}

class NodeSet {
  readonly nodes: readonly JsonPathMatch[];

  constructor(nodes: readonly Readonly<JsonPathMatch>[]) {
    this.nodes = nodes;
  }
}

function toSingleValue(value: EvaluatedValue): JsonValue | undefined {
  if (value instanceof NodeSet) return value.nodes.length === 1 ? value.nodes[0]?.value : undefined;
  return value;
}

function isTruthy(value: Readonly<EvaluatedValue>): boolean {
  if (value instanceof NodeSet) return value.nodes.length > 0;
  return value !== undefined && value !== false && value !== null;
}

function compareValues(
  operator: ComparisonOperator,
  left: JsonValue | undefined,
  rightValue: JsonValue | undefined,
  regex: { readonly pattern: string; readonly flags: string } | undefined,
): boolean {
  if (regex)
    return typeof left === "string" && testPattern(regex.pattern, regex.flags, left, false);
  switch (operator) {
    case "==":
      return deepEqual(left, rightValue);
    case "!=":
      return !deepEqual(left, rightValue);
    case "=~":
      return typeof left === "string" && typeof rightValue === "string"
        ? testPattern(rightValue, "", left, false)
        : false;
    case "<":
    case "<=":
    case ">":
    case ">=": {
      const comparable =
        (typeof left === "number" && typeof rightValue === "number") ||
        (typeof left === "string" && typeof rightValue === "string");
      if (!comparable)
        return (operator === "<=" || operator === ">=") && deepEqual(left, rightValue);
      if (operator === "<") return left < rightValue;
      if (operator === "<=") return left <= rightValue;
      if (operator === ">") return left > rightValue;
      return left >= rightValue;
    }
    default:
      throw new RangeError("Unexpected operator");
  }
}

function deepEqual(left: JsonValue | undefined, right: JsonValue | undefined): boolean {
  if (left === right) return true;
  if (left === null || right === null || typeof left !== "object" || typeof right !== "object") {
    return false;
  }
  if (isJsonArray(left))
    return (
      isJsonArray(right) &&
      left.length === right.length &&
      left.every(function equalElement(item, index) {
        return deepEqual(item, right[index]);
      })
    );
  if (isJsonArray(right)) return false;
  const leftEntries = Object.entries(left);
  if (leftEntries.length !== Object.keys(right).length) return false;
  return leftEntries.every(function matchesRight([key, value]: readonly [string, JsonValue]) {
    return Object.hasOwn(right, key) && deepEqual(value, right[key]);
  });
}

function testPattern(pattern: string, flags: string, text: string, whole: boolean) {
  try {
    return new RegExp(whole ? `^(?:${pattern})$` : pattern, `${flags}u`).test(text);
  } catch {
    return false;
  }
}

function callFunction(name: string, args: readonly EvaluatedValue[]): EvaluatedValue {
  const [first, second] = args;
  switch (name) {
    case "length":
      return measureLength(toSingleValue(first));
    case "count":
      return first instanceof NodeSet ? first.nodes.length : undefined;
    case "value":
      return toSingleValue(first);
    case "match":
    case "search": {
      const text = toSingleValue(first);
      const pattern = toSingleValue(second);
      return typeof text === "string" && typeof pattern === "string"
        ? testPattern(pattern, "", text, name === "match")
        : false;
    }
    default:
      return undefined;
  }
}

function measureLength(value: JsonValue | undefined): number | undefined {
  if (typeof value === "string") return countCodePoints(value);
  if (isJsonArray(value)) return value.length;
  if (value !== null && typeof value === "object") return Object.keys(value).length;
  return undefined;
}

function applyPathFunction(name: PathFunctionName, value: JsonValue): JsonValue | undefined {
  if (name === "length") return measureLength(value);
  if (name === "keys") {
    return value !== null && typeof value === "object" && !isJsonArray(value)
      ? Object.keys(value)
      : undefined;
  }
  if (!isJsonArray(value)) return undefined;
  const numbers = value.filter(function isNumber(item): item is number {
    return typeof item === "number";
  });
  if (numbers.length === 0) return undefined;
  if (name === "min")
    return numbers.reduce(function pickLower(lower, item) {
      return Math.min(lower, item);
    });
  if (name === "max")
    return numbers.reduce(function pickHigher(higher, item) {
      return Math.max(higher, item);
    });
  const sum = numbers.reduce(function add(total, item) {
    return total + item;
  }, 0);
  return name === "sum" ? sum : sum / numbers.length;
}
