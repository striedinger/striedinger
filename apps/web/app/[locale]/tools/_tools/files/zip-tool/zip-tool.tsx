"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ZipToolMessageKey } from "./zip-tool-messages";

import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { ZipBrowser } from "./zip-browser";
import { ZipCreator } from "./zip-creator";

interface ZipToolProps {
  readonly locale: string;
  readonly messages: ToolMessages<ZipToolMessageKey>;
}

export function ZipTool({ locale, messages }: ZipToolProps): React.JSX.Element {
  const [mode, setMode] = useState<"browse" | "create">("browse");

  return (
    <>
      <IosSegmentedControl
        label={messages.Mode}
        value={mode}
        options={[
          { value: "browse", label: messages.Browse },
          { value: "create", label: messages.Create },
        ]}
        onChange={setMode}
      />
      {mode === "browse" ? (
        <ZipBrowser locale={locale} messages={messages} />
      ) : (
        <ZipCreator locale={locale} messages={messages} />
      )}
    </>
  );
}
