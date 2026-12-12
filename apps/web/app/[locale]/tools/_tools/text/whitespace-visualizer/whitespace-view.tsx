import type * as React from "react";
import type { ReactNode } from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";

import type { WhitespaceToken } from "./inspect-whitespace";

interface WhitespaceViewProps {
  readonly label: string;
  readonly tokens: readonly WhitespaceToken[];
}

const lineEndSymbols = { "\n": "¶", "\r": "␍", "\r\n": "␍¶" } as const;
const whitespaceSymbols = { nbsp: "°", space: "·", tab: "→" } as const;

function renderToken(token: WhitespaceToken, key: number): ReactNode {
  switch (token.kind) {
    case "text":
      return token.value;
    case "lineEnd":
      return (
        <span key={key}>
          <span aria-hidden="true" className="text-ios-tertiary-label select-none">
            {lineEndSymbols[token.value]}
          </span>
          {"\n"}
        </span>
      );
    case "invisible":
      return (
        <span
          key={key}
          className="mx-px rounded-ios-xs bg-ios-purple/15 px-0.5 text-ios-caption2 font-semibold text-ios-purple select-none"
        >
          {token.label}
        </span>
      );
    case "space":
    case "tab":
    case "nbsp":
      return (
        <span
          key={key}
          className={cn(
            "select-none",
            token.kind === "tab" && "inline-block w-[4ch]",
            token.trailing ? "bg-ios-red/25 text-ios-red" : "text-ios-tertiary-label",
          )}
        >
          {whitespaceSymbols[token.kind]}
        </span>
      );
    default:
      throw new RangeError("Unexpected kind");
  }
}

export function WhitespaceView({ label, tokens }: WhitespaceViewProps): React.JSX.Element {
  const nodes: ReactNode[] = [];
  let offset = 0;
  for (const token of tokens) {
    nodes.push(renderToken(token, offset));
    offset += token.value.length;
  }

  return (
    <section
      aria-label={label}
      className="max-h-128 min-h-32 overflow-auto rounded-ios-xl bg-ios-grouped-cell px-4 py-3.5"
    >
      <Text
        as="pre"
        family="mono"
        className="text-ios-subheadline wrap-anywhere whitespace-pre-wrap tab-4 text-ios-label"
      >
        {nodes}
      </Text>
    </section>
  );
}
