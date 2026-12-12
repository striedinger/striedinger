"use client";
import type * as React from "react";

import { useState } from "react";

import type { MathPanelProps } from "./math-panel-props";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { formatPrecise } from "../shared/calculator-format";
import { finiteOrZero } from "../shared/finite-or-zero";
import { ResultHero } from "../shared/result-hero";
import { ResultRows } from "../shared/result-rows";
import { solveQuadratic } from "./algebra";

export function QuadraticPanel({ locale, messages }: MathPanelProps): React.JSX.Element {
  const [a, setA] = useState(1);
  const [b, setB] = useState(-3);
  const [c, setC] = useState(2);
  const solution = solveQuadratic(finiteOrZero(a), finiteOrZero(b), finiteOrZero(c));

  function number(value: number) {
    return formatPrecise(locale, value, 10);
  }

  function signed(value: number) {
    return value < 0 ? `− ${number(-value)}` : `+ ${number(value)}`;
  }

  function factor(root: number) {
    return root === 0 ? "x" : `(x ${signed(-root)})`;
  }

  const equation = `${number(finiteOrZero(a))}x² ${signed(finiteOrZero(b))}x ${signed(finiteOrZero(c))} = 0`;
  const leading = finiteOrZero(a) === 1 ? "" : number(finiteOrZero(a));

  function describe(): {
    readonly label: string;
    readonly value: string;
    readonly rows: readonly (readonly [string, string])[];
  } {
    switch (solution.kind) {
      case "all":
        return { label: messages.Roots, value: messages["Every number is a solution"], rows: [] };
      case "none":
        return { label: messages.Roots, value: messages["No solution"], rows: [] };
      case "linear":
        return {
          label: messages["Linear equation"],
          value: `x = ${number(solution.root)}`,
          rows: [],
        };
      case "real": {
        const [first, second] = solution.roots;
        const isDouble = first === second;
        return {
          label: isDouble ? messages["One repeated root"] : messages["Two real roots"],
          value: isDouble
            ? `x = ${number(first)}`
            : `x₁ = ${number(first)}, x₂ = ${number(second)}`,
          rows: [
            [messages.Discriminant, number(solution.discriminant)],
            [messages.Vertex, `(${number(solution.vertex[0])}, ${number(solution.vertex[1])})`],
            [
              messages["Factored form"],
              isDouble
                ? `${leading}${factor(first)}²`
                : `${leading}${factor(first)}${factor(second)}`,
            ],
          ],
        };
      }
      case "complex": {
        const imaginary = `${number(solution.imaginary)}i`;
        return {
          label: messages["Two complex roots"],
          value: `x = ${number(solution.real)} ± ${imaginary}`,
          rows: [
            [messages.Discriminant, number(solution.discriminant)],
            [messages.Vertex, `(${number(solution.vertex[0])}, ${number(solution.vertex[1])})`],
            [
              messages["Factored form"],
              `${leading}(x − (${number(solution.real)} + ${imaginary}))(x − (${number(solution.real)} − ${imaginary}))`,
            ],
          ],
        };
      }
      default:
        throw new RangeError("Unexpected kind");
    }
  }

  const outcome = describe();

  return (
    <>
      <IosListSection className="px-0" footer={equation}>
        <ToolNumberRow label="a" value={a} onChange={setA} />
        <ToolNumberRow label="b" value={b} onChange={setB} />
        <ToolNumberRow label="c" value={c} onChange={setC} />
      </IosListSection>
      <ResultHero
        label={outcome.label}
        value={outcome.value}
        detail="x = (−b ± √(b² − 4ac)) ÷ 2a"
      />
      {outcome.rows.length > 0 ? (
        <ResultRows copyLabel={messages.Copy} copiedLabel={messages.Copied} rows={outcome.rows} />
      ) : null}
    </>
  );
}
