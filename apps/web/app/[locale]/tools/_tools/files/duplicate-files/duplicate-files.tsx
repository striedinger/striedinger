"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { DuplicateFilesMessageKey } from "./duplicate-files-messages";

import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { DuplicateFinder } from "./duplicate-finder";
import { FileComparer } from "./file-comparer";

interface DuplicateFilesProps {
  readonly locale: string;
  readonly messages: ToolMessages<DuplicateFilesMessageKey>;
}

export function DuplicateFiles({ locale, messages }: DuplicateFilesProps): React.JSX.Element {
  const [mode, setMode] = useState<"find" | "compare">("find");

  return (
    <>
      <IosSegmentedControl
        label={messages.Mode}
        value={mode}
        options={[
          { value: "find", label: messages["Find Duplicates"] },
          { value: "compare", label: messages["Compare Two Files"] },
        ]}
        onChange={setMode}
      />
      {mode === "find" ? (
        <DuplicateFinder locale={locale} messages={messages} />
      ) : (
        <FileComparer locale={locale} messages={messages} />
      )}
    </>
  );
}
