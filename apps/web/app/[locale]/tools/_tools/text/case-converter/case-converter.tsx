"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { CaseConverterMessageKey } from "./case-converter-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import { convertCase, textCases, type TextCase } from "./convert-case";

interface CaseConverterProps {
  readonly messages: ToolMessages<CaseConverterMessageKey>;
}

const caseLabelKeys = {
  upper: "UPPERCASE",
  lower: "lowercase",
  title: "Title Case",
  sentence: "Sentence case",
  camel: "camelCase",
  pascal: "PascalCase",
  snake: "snake_case",
  kebab: "kebab-case",
  constant: "CONSTANT_CASE",
  dot: "dot.case",
  path: "path/case",
  slug: "URL slug",
} as const satisfies Record<TextCase, CaseConverterMessageKey>;

export function CaseConverter({ messages }: CaseConverterProps): React.JSX.Element {
  const [input, setInput] = useState("");
  const [textCase, setTextCase] = useState<TextCase>("title");
  const debouncedInput = useDebouncedValue(input, 120);
  const output = convertCase(debouncedInput, textCase);

  return (
    <>
      <ToolTextPane
        heading={messages.Input}
        value={input}
        placeholder={messages["Type or paste text to convert"]}
        onChange={setInput}
      />
      <IosListSection className="px-0">
        <ToolSelectRow
          label={messages.Case}
          value={textCase}
          options={textCases.map(function createOption(value) {
            return { value, label: messages[caseLabelKeys[value]] };
          })}
          onChange={setTextCase}
        />
      </IosListSection>
      <ToolTextPane
        heading={messages.Output}
        value={output}
        action={
          <ToolCopyButton label={messages.Copy} copiedLabel={messages.Copied} value={output} />
        }
        footer={messages["Everything runs on this device. Nothing is uploaded."]}
      />
    </>
  );
}
