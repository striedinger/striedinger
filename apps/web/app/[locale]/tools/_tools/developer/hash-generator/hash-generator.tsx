"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { HashGeneratorMessageKey } from "./hash-generator-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { digestFormats, type DigestFormat } from "./hash-algorithms";
import { HashFilesPanel } from "./hash-files-panel";
import { HashTextPanel } from "./hash-text-panel";

interface HashGeneratorProps {
  readonly messages: ToolMessages<HashGeneratorMessageKey>;
}

const formatLabels = {
  hex: "Lowercase hex",
  "hex-upper": "Uppercase hex",
  base64: "Base64",
} as const satisfies Record<DigestFormat, HashGeneratorMessageKey>;

export interface HashSettings {
  readonly expected: string;
  readonly format: DigestFormat;
  readonly hmacKey: string | null;
}

export function HashGenerator({ messages }: HashGeneratorProps): React.JSX.Element {
  const [mode, setMode] = useState<"text" | "files">("text");
  const [format, setFormat] = useState<DigestFormat>("hex");
  const [isHmac, setIsHmac] = useState(false);
  const [hmacKey, setHmacKey] = useState("");
  const [expected, setExpected] = useState("");
  const settings: HashSettings = { expected, format, hmacKey: isHmac ? hmacKey : null };

  return (
    <>
      <IosSegmentedControl
        label={messages.Mode}
        value={mode}
        options={[
          { value: "text", label: messages.Text },
          { value: "files", label: messages.Files },
        ]}
        onChange={setMode}
      />
      <IosListSection
        className="px-0"
        header={messages.Options}
        footer={isHmac ? messages["HMAC applies to MD5, SHA-1, SHA-2, and SHA-3."] : undefined}
      >
        <ToolSelectRow
          label={messages["Output format"]}
          value={format}
          options={digestFormats.map(function createOption(value) {
            return { value, label: messages[formatLabels[value]] };
          })}
          onChange={setFormat}
        />
        <IosSwitchRow label={messages.HMAC} checked={isHmac} onCheckedChange={setIsHmac} />
        {isHmac ? (
          <ToolTextInputRow
            label={messages["Secret key"]}
            type="password"
            value={hmacKey}
            onChange={setHmacKey}
          />
        ) : null}
        <ToolTextInputRow
          label={messages["Expected checksum"]}
          monospace
          value={expected}
          placeholder={messages["Paste a checksum to compare"]}
          onChange={setExpected}
        />
      </IosListSection>
      {mode === "text" ? (
        <HashTextPanel settings={settings} messages={messages} />
      ) : (
        <HashFilesPanel settings={settings} messages={messages} />
      )}
    </>
  );
}
