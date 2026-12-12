"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { CssStyleGeneratorMessageKey } from "./css-style-generator-messages";

import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { ButtonEditor } from "./button-editor";
import { GlassEditor } from "./glass-editor";
import { NeoBrutalEditor } from "./neo-brutal-editor";
import { SoftUiEditor } from "./soft-ui-editor";

interface CssStyleGeneratorProps {
  readonly messages: ToolMessages<CssStyleGeneratorMessageKey>;
}

type StyleMode = "glass" | "soft" | "brutal" | "button";

export function CssStyleGenerator({ messages }: CssStyleGeneratorProps): React.JSX.Element {
  const [mode, setMode] = useState<StyleMode>("glass");

  return (
    <>
      <IosSegmentedControl
        label={messages.Mode}
        value={mode}
        options={[
          { value: "glass", label: messages.Glass },
          { value: "soft", label: messages["Soft UI"] },
          { value: "brutal", label: messages["Neo-brutalism"] },
          { value: "button", label: messages.Button },
        ]}
        onChange={setMode}
      />
      {mode === "glass" ? <GlassEditor messages={messages} /> : null}
      {mode === "soft" ? <SoftUiEditor messages={messages} /> : null}
      {mode === "brutal" ? <NeoBrutalEditor messages={messages} /> : null}
      {mode === "button" ? <ButtonEditor messages={messages} /> : null}
    </>
  );
}
