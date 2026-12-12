"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { CodeFormatterMessageKey } from "./code-formatter-messages";

import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { CodeFormatPanel } from "./code-format-panel";
import { InClauseBuilder } from "./in-clause-builder";

interface CodeFormatterProps {
  readonly messages: ToolMessages<CodeFormatterMessageKey>;
}

type CodeFormatterView = "formatter" | "in-clause";

export function CodeFormatter({ messages }: CodeFormatterProps): React.JSX.Element {
  const [view, setView] = useState<CodeFormatterView>("formatter");

  return (
    <div className="flex flex-col gap-6">
      <IosSegmentedControl
        label={messages.Mode}
        value={view}
        options={[
          { label: messages.Formatter, value: "formatter" },
          { label: messages["SQL IN clause"], value: "in-clause" },
        ]}
        onChange={setView}
      />
      {view === "formatter" ? (
        <CodeFormatPanel messages={messages} />
      ) : (
        <InClauseBuilder messages={messages} />
      )}
    </div>
  );
}
