"use client";
import type * as React from "react";

import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { HttpRequestMessageKey } from "./http-request-messages";
import type { RequestDraft } from "./request-model";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { parseCurlCommand } from "./parse-curl";

interface CurlImportSectionProps {
  readonly messages: ToolMessages<HttpRequestMessageKey>;
  readonly onImport: (draft: RequestDraft) => void;
}

const maximumCommandLength = 100_000;

export function CurlImportSection({
  messages,
  onImport,
}: CurlImportSectionProps): React.JSX.Element {
  const [command, setCommand] = useState("");
  const [status, setStatus] = useState<
    { readonly error: boolean; readonly text: string } | undefined
  >();

  function importCommand() {
    try {
      onImport(parseCurlCommand(command));
      setStatus({ error: false, text: messages["Imported the cURL command."] });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      setStatus({
        error: true,
        text: formatMessage(messages["This cURL command could not be read: {error}"], {
          error: reason,
        }),
      });
    }
  }

  return (
    <ToolTextPane
      heading={messages["Import cURL"]}
      value={command}
      placeholder={messages["Paste a cURL command"]}
      maxLength={maximumCommandLength}
      monospace
      size="sm"
      invalid={status?.error === true}
      action={
        <button
          type="button"
          disabled={!command.trim()}
          className={iosChipButtonClassName}
          onClick={importCommand}
        >
          {messages.Import}
        </button>
      }
      footer={
        status ? (
          <output className={cn(status.error && "text-ios-red")}>{status.text}</output>
        ) : undefined
      }
      onChange={function updateCommand(value) {
        setCommand(value);
        setStatus(undefined);
      }}
    />
  );
}
