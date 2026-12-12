"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { TypeScaleMessageKey } from "./type-scale-messages";

import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { GoldenRatioSplitter } from "./golden-ratio-splitter";
import { TypeScaleEditor } from "./type-scale-editor";

interface TypeScaleToolProps {
  readonly messages: ToolMessages<TypeScaleMessageKey>;
}

export function TypeScaleTool({ messages }: TypeScaleToolProps): React.JSX.Element {
  const [mode, setMode] = useState<"scale" | "golden">("scale");

  return (
    <>
      <IosSegmentedControl
        label={messages.Mode}
        value={mode}
        options={[
          { value: "scale", label: messages["Type scale"] },
          { value: "golden", label: messages["Golden ratio"] },
        ]}
        onChange={setMode}
      />
      {mode === "scale" ? (
        <TypeScaleEditor messages={messages} />
      ) : (
        <GoldenRatioSplitter messages={messages} />
      )}
    </>
  );
}
