"use client";
import type * as React from "react";

import { useState } from "react";

import type { MathPanelProps } from "./math-panel-props";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import { ResultHero } from "../shared/result-hero";
import { ResultRows } from "../shared/result-rows";
import { bigTwo, bigZero } from "./big-constants";
import { absBigInt, parseBigInt } from "./big-integers";
import { deterministicPrimeLimit, factorize, isPrime, nextPrime, previousPrime } from "./primes";
import { toSuperscript } from "./superscript";

const maxDigits = 30;
const maxFactorDigits = 20;

export function PrimePanel({ messages }: MathPanelProps): React.JSX.Element {
  const [text, setText] = useState("360");
  const debouncedText = useDebouncedValue(text, 200);
  const value = parseBigInt(debouncedText);
  const isTooLong = value !== null && absBigInt(value).toString().length > maxDigits;

  function renderResult() {
    if (value === null || isTooLong) {
      return (
        <ResultHero
          isError
          label={messages.Number}
          value={
            value === null
              ? messages["Enter an integer."]
              : formatMessage(messages["Enter an integer with up to {count} digits."], {
                  count: maxDigits,
                })
          }
        />
      );
    }
    const prime = isPrime(value);
    const verdict =
      value < bigTwo
        ? messages["Neither prime nor composite"]
        : prime
          ? value < deterministicPrimeLimit
            ? messages.Prime
            : messages["Probably prime"]
          : messages["Not prime"];
    const canFactor = absBigInt(value).toString().length <= maxFactorDigits;
    const factors = canFactor && value !== bigZero ? factorize(value) : null;
    const previous = previousPrime(value);
    const rows: (readonly [string, string])[] = [];
    if (factors && factors.length > 0) {
      rows.push(
        [
          messages["Prime factorization"],
          `${value < bigZero ? "−1 × " : ""}${factors
            .map(function describeFactor(factor) {
              return `${factor.prime}${factor.exponent > 1 ? toSuperscript(factor.exponent) : ""}`;
            })
            .join(" × ")}`,
        ],
        [
          messages["Number of divisors"],
          String(
            factors.reduce(function countDivisors(count, factor) {
              return count * (factor.exponent + 1);
            }, 1),
          ),
        ],
      );
    }
    rows.push([messages["Next prime"], String(nextPrime(value))]);
    if (previous !== null) rows.push([messages["Previous prime"], String(previous)]);
    return (
      <>
        <ResultHero label={String(value)} value={verdict} />
        <ResultRows copyLabel={messages.Copy} copiedLabel={messages.Copied} rows={rows} />
      </>
    );
  }

  return (
    <>
      <IosListSection
        className="px-0"
        footer={`${messages["Primality is exact below 3.3 × 10²⁴; larger numbers pass a strong probable-prime test."]} ${formatMessage(messages["Factorization is available for numbers up to {count} digits."], { count: maxFactorDigits })}`}
      >
        <ToolTextInputRow label={messages.Number} value={text} monospace onChange={setText} />
      </IosListSection>
      {renderResult()}
    </>
  );
}
