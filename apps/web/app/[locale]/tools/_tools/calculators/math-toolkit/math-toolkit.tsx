"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { MathToolkitMessageKey } from "./math-toolkit-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { FactorialPanel } from "./factorial-panel";
import { FractionPanel } from "./fraction-panel";
import { GcdLcmPanel } from "./gcd-lcm-panel";
import { LogarithmPanel } from "./logarithm-panel";
import { ModuloPanel } from "./modulo-panel";
import { PowerRootPanel } from "./power-root-panel";
import { PrimePanel } from "./prime-panel";
import { QuadraticPanel } from "./quadratic-panel";
import { RatioPanel } from "./ratio-panel";

interface MathToolkitProps {
  readonly locale: string;
  readonly messages: ToolMessages<MathToolkitMessageKey>;
}

const mathModes = [
  "prime",
  "gcd-lcm",
  "factorial",
  "power",
  "logarithm",
  "modulo",
  "quadratic",
  "fraction",
  "ratio",
] as const;

type MathMode = (typeof mathModes)[number];

const modeLabelKeys = {
  prime: "Prime numbers",
  "gcd-lcm": "GCD and LCM",
  factorial: "Factorial",
  power: "Powers and roots",
  logarithm: "Logarithms",
  modulo: "Modulo",
  quadratic: "Quadratic equation",
  fraction: "Fractions",
  ratio: "Ratios and proportions",
} as const satisfies Record<MathMode, MathToolkitMessageKey>;

export function MathToolkit({ locale, messages }: MathToolkitProps): React.JSX.Element {
  const [mode, setMode] = useState<MathMode>("prime");
  const panelProps = { locale, messages };

  return (
    <>
      <IosListSection className="px-0">
        <ToolSelectRow
          label={messages.Tool}
          value={mode}
          options={mathModes.map(function createOption(value) {
            return { value, label: messages[modeLabelKeys[value]] };
          })}
          onChange={setMode}
        />
      </IosListSection>
      {mode === "prime" ? <PrimePanel {...panelProps} /> : null}
      {mode === "gcd-lcm" ? <GcdLcmPanel {...panelProps} /> : null}
      {mode === "factorial" ? <FactorialPanel {...panelProps} /> : null}
      {mode === "power" ? <PowerRootPanel {...panelProps} /> : null}
      {mode === "logarithm" ? <LogarithmPanel {...panelProps} /> : null}
      {mode === "modulo" ? <ModuloPanel {...panelProps} /> : null}
      {mode === "quadratic" ? <QuadraticPanel {...panelProps} /> : null}
      {mode === "fraction" ? <FractionPanel {...panelProps} /> : null}
      {mode === "ratio" ? <RatioPanel {...panelProps} /> : null}
    </>
  );
}
