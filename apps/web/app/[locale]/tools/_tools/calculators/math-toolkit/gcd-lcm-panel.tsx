"use client";
import type * as React from "react";

import { useState } from "react";

import type { MathPanelProps } from "./math-panel-props";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { ResultHero } from "../shared/result-hero";
import { ResultRows } from "../shared/result-rows";
import { bigOne } from "./big-constants";
import { gcdAndLcm, parseBigIntList } from "./big-integers";

const maxNumbers = 100;

export function GcdLcmPanel({ messages }: MathPanelProps): React.JSX.Element {
  const [text, setText] = useState("12, 18, 24");
  const values = parseBigIntList(text);
  const isValid = values !== null && values.length > 0 && values.length <= maxNumbers;

  if (!isValid) {
    return (
      <>
        <IosListSection className="px-0">
          <ToolTextInputRow label={messages.Numbers} value={text} monospace onChange={setText} />
        </IosListSection>
        <ResultHero
          isError
          label={messages["GCD and LCM"]}
          value={messages["Enter integers separated by commas or spaces."]}
        />
      </>
    );
  }

  const result = gcdAndLcm(values);

  return (
    <>
      <IosListSection className="px-0">
        <ToolTextInputRow label={messages.Numbers} value={text} monospace onChange={setText} />
      </IosListSection>
      <ResultHero
        label={messages["Greatest common divisor"]}
        value={String(result.gcd)}
        detail={result.gcd === bigOne && values.length > 1 ? messages.Coprime : undefined}
      />
      <ResultRows
        copyLabel={messages.Copy}
        copiedLabel={messages.Copied}
        rows={[
          [messages["Greatest common divisor"], String(result.gcd)],
          [messages["Least common multiple"], String(result.lcm)],
        ]}
      />
    </>
  );
}
