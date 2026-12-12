"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { Base64MessageKey } from "./base64-messages";

import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { Base64FileDecoder } from "./base64-file-decoder";
import { Base64FileEncoder } from "./base64-file-encoder";
import { Base64TextPanel } from "./base64-text-panel";

interface Base64ToolProps {
  readonly messages: ToolMessages<Base64MessageKey>;
}

type Base64Mode = "text" | "encode-file" | "decode-file";

export function Base64Tool({ messages }: Base64ToolProps): React.JSX.Element {
  const [mode, setMode] = useState<Base64Mode>("text");

  return (
    <>
      <IosSegmentedControl
        label={messages.Mode}
        value={mode}
        options={[
          { value: "text", label: messages.Text },
          { value: "encode-file", label: messages["File to Base64"] },
          { value: "decode-file", label: messages["Base64 to file"] },
        ]}
        onChange={setMode}
      />
      {mode === "text" ? <Base64TextPanel messages={messages} /> : null}
      {mode === "encode-file" ? <Base64FileEncoder messages={messages} /> : null}
      {mode === "decode-file" ? <Base64FileDecoder messages={messages} /> : null}
    </>
  );
}
