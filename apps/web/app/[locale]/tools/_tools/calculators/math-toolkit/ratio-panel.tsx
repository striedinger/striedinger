"use client";
import type * as React from "react";

import { useState } from "react";

import type { MathPanelProps } from "./math-panel-props";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { formatPrecise } from "../shared/calculator-format";
import { ResultHero } from "../shared/result-hero";
import { ResultRows } from "../shared/result-rows";
import { simplifyRatio, solveProportion } from "./ratios";

export function RatioPanel({ locale, messages }: MathPanelProps): React.JSX.Element {
  const [ratioText, setRatioText] = useState("1920:1080");
  const [scale, setScale] = useState(2);
  const [a, setA] = useState(2);
  const [b, setB] = useState(3);
  const [c, setC] = useState(10);
  const simplified = simplifyRatio(ratioText);
  const x = solveProportion(a, b, c);

  function number(value: number) {
    return formatPrecise(locale, value, 10);
  }

  const terms = simplified?.map(Number) ?? [];
  const firstTerm = terms[0] ?? 0;
  const lastTerm = terms.at(-1) ?? 0;

  return (
    <>
      <IosListSection
        className="px-0"
        header={messages.Ratio}
        footer={messages["Enter terms separated by colons, such as 16:9."]}
      >
        <ToolTextInputRow
          label={messages.Ratio}
          value={ratioText}
          monospace
          onChange={setRatioText}
        />
        <ToolNumberRow label={messages["Scale factor"]} value={scale} onChange={setScale} />
      </IosListSection>
      {simplified ? (
        <>
          <ResultHero label={messages["Simplified ratio"]} value={simplified.join(" : ")} />
          <ResultRows
            copyLabel={messages.Copy}
            copiedLabel={messages.Copied}
            rows={[
              ...(terms.length === 2 && firstTerm > 0
                ? [["1 : n", `1 : ${number(lastTerm / firstTerm)}`] as const]
                : []),
              ...(terms.length === 2 && lastTerm > 0
                ? [["n : 1", `${number(firstTerm / lastTerm)} : 1`] as const]
                : []),
              [
                messages["Scaled ratio"],
                terms
                  .map(function scaleTerm(term) {
                    return number(term * scale);
                  })
                  .join(" : "),
              ],
            ]}
          />
        </>
      ) : (
        <ResultHero
          isError
          label={messages["Simplified ratio"]}
          value={messages["Enter terms separated by colons, such as 16:9."]}
        />
      )}
      <IosListSection className="px-0" header={messages["Solve a : b = c : x"]}>
        <ToolNumberRow label="a" value={a} onChange={setA} />
        <ToolNumberRow label="b" value={b} onChange={setB} />
        <ToolNumberRow label="c" value={c} onChange={setC} />
      </IosListSection>
      <ResultHero
        label="x"
        value={number(x)}
        detail={`${number(a)} : ${number(b)} = ${number(c)} : ${number(x)} · x = b × c ÷ a`}
      />
    </>
  );
}
