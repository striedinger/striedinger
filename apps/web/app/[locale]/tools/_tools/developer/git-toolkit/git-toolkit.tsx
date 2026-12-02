"use client";

import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { GitToolkitMessageKey } from "./git-toolkit-messages";

import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { BranchPanel } from "./branch-panel";
import { CommitPanel } from "./commit-panel";
import { GitignorePanel } from "./gitignore-panel";

interface GitToolkitProps {
  messages: ToolMessages<GitToolkitMessageKey>;
}

type GitMode = "gitignore" | "commit" | "branch";

export function GitToolkit({ messages }: GitToolkitProps) {
  const [mode, setMode] = useState<GitMode>("commit");

  return (
    <>
      <IosSegmentedControl
        label={messages.Mode}
        value={mode}
        options={[
          { value: "commit", label: messages.Commit },
          { value: "branch", label: messages.Branch },
          { value: "gitignore", label: ".gitignore" },
        ]}
        onChange={setMode}
      />
      {mode === "gitignore" ? <GitignorePanel messages={messages} /> : null}
      {mode === "commit" ? <CommitPanel messages={messages} /> : null}
      {mode === "branch" ? <BranchPanel messages={messages} /> : null}
      <Text className="px-5 text-ios-footnote text-ios-secondary-label">
        {messages["Everything runs on this device. Nothing is uploaded."]}
      </Text>
    </>
  );
}
