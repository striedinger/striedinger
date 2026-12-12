"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { DiffCheckerMessageKey } from "./diff-checker-messages";

import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";

export interface DiffDocument {
  readonly name: string;
  readonly text: string;
}

interface DiffInputPaneProps {
  readonly document: DiffDocument;
  readonly heading: string;
  readonly messages: ToolMessages<DiffCheckerMessageKey>;
  readonly onChange: (document: DiffDocument) => void;
  readonly placeholder: string;
}

const maximumTextLength = 2_000_000;
const textFileTypes =
  "text/*,.txt,.md,.json,.csv,.tsv,.xml,.yaml,.yml,.toml,.ini,.log,.js,.mjs,.cjs,.ts,.tsx,.jsx,.css,.scss,.html,.svg,.sql,.py,.rb,.go,.rs,.java,.kt,.swift,.c,.cc,.cpp,.h,.hpp,.cs,.php,.sh,.env,.diff,.patch";

export function DiffInputPane({
  document,
  heading,
  messages,
  onChange,
  placeholder,
}: DiffInputPaneProps): React.JSX.Element {
  const [hasReadError, setHasReadError] = useState(false);

  async function openFile([file]: readonly File[]) {
    if (!file) return;
    setHasReadError(false);
    try {
      if (file.size > maximumTextLength) throw new RangeError(file.name);
      onChange({ name: file.name, text: await file.text() });
    } catch {
      setHasReadError(true);
    }
  }

  return (
    <ToolTextPane
      heading={heading}
      value={document.text}
      placeholder={placeholder}
      maxLength={maximumTextLength}
      monospace
      size="lg"
      action={
        <ToolFileButton
          accept={textFileTypes}
          label={messages["Open file"]}
          onFiles={function readChosenFile(files) {
            void openFile(files);
          }}
        />
      }
      footer={
        hasReadError ? (
          <Text as="span" role="alert" className="text-ios-red">
            {messages["This file could not be read."]}
          </Text>
        ) : undefined
      }
      onChange={function updateText(text) {
        setHasReadError(false);
        onChange({ name: document.name, text });
      }}
    />
  );
}
