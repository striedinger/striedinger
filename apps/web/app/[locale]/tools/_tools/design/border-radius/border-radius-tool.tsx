"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { BorderRadiusMessageKey } from "./border-radius-messages";

import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { BlobEditor } from "./blob-editor";
import { CornerRadiusEditor } from "./corner-radius-editor";

interface BorderRadiusToolProps {
  readonly messages: ToolMessages<BorderRadiusMessageKey>;
}

export function BorderRadiusTool({ messages }: BorderRadiusToolProps): React.JSX.Element {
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
