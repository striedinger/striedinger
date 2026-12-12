"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { SemverCalculatorMessageKey } from "./semver-calculator-messages";
import type { SemverTools } from "./semver-labels";

import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";

interface SortSectionProps {
  readonly isLoose: boolean;
  readonly messages: ToolMessages<SemverCalculatorMessageKey>;
  readonly tools: SemverTools;
}

export function SortSection<Props extends SortSectionProps>({
  isLoose,
  messages,
  tools,
}: Readonly<Props>): React.JSX.Element {
  const [input, setInput] = useState("1.10.0\n1.2.0\n1.2.0-rc.1\n0.9.12\n2.0.0-alpha\n1.2.10");
  const [order, setOrder] = useState<"ascending" | "descending">("ascending");
  const { sorted, invalid } = tools.sortVersions(
    input.split("\n"),
    order === "descending",
    isLoose,
  );
  const output = sorted.join("\n");

  return (
    <>
      <IosSegmentedControl
        label={messages.Sort}
        value={order}
        options={[
          { value: "ascending", label: messages.Ascending },
          { value: "descending", label: messages.Descending },
        ]}
        onChange={setOrder}
      />
      <div className="grid gap-6 lg:grid-cols-2 lg:gap-5">
        <ToolTextPane
          heading={messages["Versions to sort"]}
          value={input}
          placeholder={messages["One version per line"]}
          monospace
          size="sm"
          onChange={setInput}
        />
        <ToolTextPane
          heading={messages.Sorted}
          value={output}
          monospace
          size="sm"
          action={
            <ToolCopyButton label={messages.Copy} copiedLabel={messages.Copied} value={output} />
          }
          footer={
            invalid.length > 0
              ? formatMessage(messages["Ignored lines that are not versions: {lines}"], {
                  lines: invalid.slice(0, 10).join(", "),
                })
              : undefined
          }
        />
      </div>
    </>
  );
}
