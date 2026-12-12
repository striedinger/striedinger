"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { InClauseQuoting } from "./build-in-clause";
import type { CodeFormatterMessageKey } from "./code-formatter-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { buildInClause } from "./build-in-clause";

interface InClauseBuilderProps {
  readonly messages: ToolMessages<CodeFormatterMessageKey>;
}

const chunkSizes = ["0", "100", "500", "1000"] as const;
type ChunkSize = (typeof chunkSizes)[number];

export function InClauseBuilder({ messages }: InClauseBuilderProps): React.JSX.Element {
  const [values, setValues] = useState("");
  const [column, setColumn] = useState("");
  const [quoting, setQuoting] = useState<InClauseQuoting>("auto");
  const [dedupe, setDedupe] = useState(true);
  const [chunkSize, setChunkSize] = useState<ChunkSize>("0");
  const result = buildInClause(values, {
    chunkSize: Number(chunkSize),
    column,
    dedupe,
    quoting,
  });

  return (
    <>
      <ToolTextPane
        heading={messages.Values}
        value={values}
        placeholder={messages["Paste values, one per line or separated by commas."]}
        monospace
        onChange={setValues}
      />
      <IosListSection className="px-0" header={messages.Options}>
        <ToolTextInputRow
          label={messages["Column name"]}
          value={column}
          placeholder={messages["Optional, such as user_id"]}
          monospace
          onChange={setColumn}
        />
        <ToolSelectRow
          label={messages.Quotes}
          value={quoting}
          options={[
            { label: messages.Auto, value: "auto" },
            { label: messages["Single quotes"], value: "single" },
            { label: messages["Double quotes"], value: "double" },
            { label: messages.None, value: "none" },
          ]}
          onChange={setQuoting}
        />
        <IosSwitchRow
          label={messages["Remove duplicates"]}
          checked={dedupe}
          onCheckedChange={setDedupe}
        />
        <ToolSelectRow
          label={messages["Values per list"]}
          value={chunkSize}
          options={chunkSizes.map(function toOption(size) {
            return { label: size === "0" ? messages["No limit"] : size, value: size };
          })}
          onChange={setChunkSize}
        />
      </IosListSection>
      <ToolTextPane
        heading={messages.Output}
        value={result.sql}
        monospace
        size="sm"
        footer={
          <span aria-live="polite">
            {formatMessage(messages["{count} values"], { count: result.count.toLocaleString() })}
          </span>
        }
        action={
          <ToolCopyButton label={messages.Copy} copiedLabel={messages.Copied} value={result.sql} />
        }
      />
    </>
  );
}
