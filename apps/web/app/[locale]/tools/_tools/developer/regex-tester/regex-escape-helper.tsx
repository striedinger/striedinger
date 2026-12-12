"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { RegexTesterMessageKey } from "./regex-tester-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolCopyValueRow } from "../../../../../../components/tools/tool-copy-value-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { escapeRegex } from "./regex-run";

interface RegexEscapeHelperProps {
  readonly messages: ToolMessages<RegexTesterMessageKey>;
  readonly onInsert: (escaped: string) => void;
}

export function RegexEscapeHelper({
  messages,
  onInsert,
}: RegexEscapeHelperProps): React.JSX.Element {
  const [text, setText] = useState("");
  const escaped = escapeRegex(text);

  return (
    <IosListSection
      className="px-0"
      header={messages["Escape text"]}
      footer={
        <button
          type="button"
          disabled={!text}
          className={iosChipButtonClassName}
          onClick={function insertEscaped() {
            onInsert(escaped);
          }}
        >
          {messages["Insert into pattern"]}
        </button>
      }
    >
      <ToolTextInputRow
        label={messages["Text to escape"]}
        value={text}
        onChange={setText}
        monospace
      />
      {text ? (
        <ToolCopyValueRow
          label={messages["Escaped pattern"]}
          value={escaped}
          copyLabel={messages.Copy}
          copiedLabel={messages.Copied}
        />
      ) : null}
    </IosListSection>
  );
}
