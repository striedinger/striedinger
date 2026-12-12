"use client";
import type * as React from "react";
import type { ChangeEvent } from "react";

import { cn } from "@workspace/ui/lib/utils";

import { occurrenceKey } from "../../../lib/values";
import { maximumSvgCharacters } from "./inspect-svg";
import { SvgCodeLine } from "./svg-code-line";
import { encodeSvgTokenLines, tokenizeSvg } from "./tokenize-svg";

interface SvgCodeEditorProps {
  readonly invalid: boolean;
  readonly label: string;
  readonly onChange: (source: string) => void;
  readonly placeholder: string;
  readonly readOnly?: boolean;
  readonly value: string;
}

const maximumHighlightedCharacters = 60_000;

const codeClassName =
  "col-start-1 row-start-1 m-0 min-h-full px-4 py-3.5 font-mono text-[14px] leading-[22px] wrap-anywhere whitespace-pre-wrap";

export function SvgCodeEditor({
  invalid,
  label,
  onChange,
  placeholder,
  readOnly = false,
  value,
}: SvgCodeEditorProps): React.JSX.Element {
  const isHighlighted = value.length <= maximumHighlightedCharacters;

  const nextKey = occurrenceKey();
  return (
    <div className="h-80 overflow-y-auto overscroll-contain rounded-ios-xl bg-ios-grouped-cell transition-shadow duration-150 focus-within:ring-2 focus-within:ring-ios-tint/35 motion-reduce:transition-none lg:h-full">
      <div className="grid min-h-full">
        <div
          aria-hidden="true"
          className={cn(codeClassName, "pointer-events-none", !isHighlighted && "invisible")}
        >
          {(isHighlighted ? encodeSvgTokenLines(tokenizeSvg(value)) : value.split("\n")).map(
            function renderLine(line) {
              return (
                <div key={nextKey(line)} className="min-h-5.5">
                  {isHighlighted ? <SvgCodeLine encodedTokens={line} /> : line}
                </div>
              );
            },
          )}
        </div>
        <textarea
          className={cn(
            codeClassName,
            "size-full resize-none overflow-hidden bg-transparent caret-ios-tint outline-none selection:bg-ios-tint/25 placeholder:text-ios-tertiary-label",
            isHighlighted ? "text-transparent" : "text-ios-label",
          )}
          value={value}
          onChange={function handleChange<EventType extends ChangeEvent<HTMLTextAreaElement>>(
            event: Readonly<EventType>,
          ) {
            onChange(event.currentTarget.value);
          }}
          placeholder={placeholder}
          readOnly={readOnly}
          aria-label={label}
          aria-invalid={invalid}
          maxLength={maximumSvgCharacters}
          spellCheck={false}
          autoCapitalize="none"
          autoComplete="off"
          autoCorrect="off"
        />
      </div>
    </div>
  );
}
