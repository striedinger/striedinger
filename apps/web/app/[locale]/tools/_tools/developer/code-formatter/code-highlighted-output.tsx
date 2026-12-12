"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useEffect, useState } from "react";

import type { CodeLanguage } from "./format-code";

import { consumeResult } from "../../../../../../lib/consume-result";
import { highlightCode } from "./highlight-code";

interface CodeHighlightedOutputProps {
  readonly code: string;
  readonly language: CodeLanguage;
  readonly label: string;
}

const highlightClassName =
  "[&_.hljs-attr]:text-ios-orange [&_.hljs-attribute]:text-ios-orange [&_.hljs-built_in]:text-ios-purple [&_.hljs-bullet]:text-ios-orange [&_.hljs-comment]:text-ios-secondary-label [&_.hljs-keyword]:text-ios-purple [&_.hljs-literal]:text-ios-purple [&_.hljs-meta]:text-ios-orange [&_.hljs-name]:text-ios-blue [&_.hljs-number]:text-ios-blue [&_.hljs-property]:text-ios-orange [&_.hljs-selector-class]:text-ios-green [&_.hljs-selector-id]:text-ios-green [&_.hljs-selector-pseudo]:text-ios-green [&_.hljs-selector-tag]:text-ios-blue [&_.hljs-string]:text-ios-red [&_.hljs-symbol]:text-ios-orange [&_.hljs-tag]:text-ios-secondary-label [&_.hljs-title]:text-ios-blue [&_.hljs-type]:text-ios-green [&_.hljs-variable]:text-ios-green";

export function CodeHighlightedOutput({
  code,
  language,
  label,
}: CodeHighlightedOutputProps): React.JSX.Element {
  const [highlighted, setHighlighted] = useState<{
    readonly code: string;
    readonly html: string;
  } | null>(null);
  const html = highlighted?.code === code ? highlighted.html : null;

  useEffect(
    function highlightOutput() {
      let isCurrent = true;
      consumeResult(highlightCode(code, language), function showHighlighted(result) {
        if (isCurrent && result !== null) setHighlighted({ code, html: result });
      }).catch(function keepPlainText() {
        if (isCurrent) setHighlighted(null);
      });
      return function ignoreStaleHighlight() {
        isCurrent = false;
      };
    },
    [code, language],
  );

  return (
    <Text
      as="pre"
      family="mono"
      aria-label={label}
      tabIndex={0}
      className="max-h-128 overflow-auto rounded-ios-xl bg-ios-grouped-cell px-4 py-3.5 text-ios-subheadline text-ios-label outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/35"
    >
      {html === null ? (
        <code>{code}</code>
      ) : (
        <code
          className={highlightClassName}
          ref={function renderPreview<ElementType extends HTMLElement>(
            element: Readonly<ElementType> | null,
          ) {
            if (element) {
              const parsed = new DOMParser().parseFromString(html, "text/html");
              element.replaceChildren(...parsed.body.childNodes);
            }
          }}
        />
      )}
    </Text>
  );
}
