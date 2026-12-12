import type * as React from "react";

import { memo } from "react";

import type { SvgTokenKind } from "./tokenize-svg";

import { hasKey, occurrenceKey } from "../../../lib/values";

interface SvgCodeLineProps {
  readonly encodedTokens: string;
}

const tokenClassNames: Readonly<Record<SvgTokenKind, string>> = {
  attribute: "text-ios-orange",
  comment: "text-ios-green",
  meta: "text-ios-secondary-label",
  punctuation: "text-ios-secondary-label",
  tag: "text-ios-purple",
  text: "text-ios-label",
  value: "text-ios-red",
};

export const SvgCodeLine = memo(function SvgCodeLine({ encodedTokens }: SvgCodeLineProps) {
  if (!encodedTokens) return null;
  const nextKey = occurrenceKey();
  return encodedTokens.split("\u0002").map(function renderToken(pair): React.JSX.Element {
    const separator = pair.indexOf("\u0001");
    const token = pair.slice(0, separator);
    const kind = hasKey(tokenClassNames, token) ? token : "text";
    return (
      <span key={nextKey(pair)} className={tokenClassNames[kind]}>
        {pair.slice(separator + 1)}
      </span>
    );
  });
});
