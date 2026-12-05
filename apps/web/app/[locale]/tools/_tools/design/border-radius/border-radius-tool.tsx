"use client";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { BorderRadiusMessageKey } from "./border-radius-messages";

import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { BlobEditor } from "./blob-editor";
import { CornerRadiusEditor } from "./corner-radius-editor";

interface BorderRadiusToolProps {
  messages: ToolMessages<BorderRadiusMessageKey>;
}

export function BorderRadiusTool({ messages }: BorderRadiusToolProps) {
  const [mode, setMode] = useState<"corners" | "blob">("corners");

  return (
    <>
      <IosSegmentedControl
        label={messages.Mode}
        value={mode}
        options={[
          { value: "corners", label: messages.Corners },
          { value: "blob", label: messages.Blob },
        ]}
        onChange={setMode}
      />
      {mode === "corners" ? (
        <CornerRadiusEditor messages={messages} />
      ) : (
        <BlobEditor messages={messages} />
      )}
    </>
  );
}
