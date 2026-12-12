"use client";
import type * as React from "react";

import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { GitToolkitMessageKey } from "./git-toolkit-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosGroupedPane } from "../../../../../../components/ios/ios-grouped-pane";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { downloadBlob } from "../../../../../../lib/download-blob";
import {
  buildGitignore,
  gitignoreTemplateIds,
  gitignoreTemplates,
  type GitignoreTemplateId,
} from "./gitignore-templates";

interface GitignorePanelProps {
  readonly messages: ToolMessages<GitToolkitMessageKey>;
}

export function GitignorePanel({ messages }: GitignorePanelProps): React.JSX.Element {
  const [selected, setSelected] = useState<GitignoreTemplateId[]>(["node", "macos", "vscode"]);
  const [customLines, setCustomLines] = useState("");
  const output = buildGitignore(selected, customLines);

  function toggleTemplate(id: GitignoreTemplateId) {
    setSelected(function updateSelection(
      current: readonly (
        | "python"
        | "go"
        | "rust"
        | "java"
        | "swift"
        | "node"
        | "nextjs"
        | "react"
        | "vite"
        | "android"
        | "unity"
        | "terraform"
        | "docker"
        | "macos"
        | "windows"
        | "linux"
        | "vscode"
        | "jetbrains"
        | "vim"
      )[],
    ) {
      return current.includes(id)
        ? current.filter(function keepOthers(other) {
            return other !== id;
          })
        : [...current, id];
    });
  }

  return (
    <>
      <IosGroupedPane heading={messages.Templates} headingId="gitignore-templates-heading">
        <fieldset
          aria-labelledby="gitignore-templates-heading"
          className="flex flex-wrap gap-2 rounded-ios-xl bg-ios-grouped-cell p-3"
        >
          {gitignoreTemplateIds.map(function renderTemplate(id) {
            const isSelected = selected.includes(id);
            return (
              <button
                key={id}
                type="button"
                aria-pressed={isSelected}
                className={cn(
                  iosChipButtonClassName,
                  isSelected && "bg-ios-tint text-white dark:text-black",
                )}
                onClick={function toggle() {
                  toggleTemplate(id);
                }}
              >
                {gitignoreTemplates[id].label}
              </button>
            );
          })}
        </fieldset>
      </IosGroupedPane>
      <div className="grid gap-6 lg:grid-cols-2 lg:gap-5">
        <ToolTextPane
          heading={messages["Custom lines"]}
          value={customLines}
          placeholder={messages["One pattern per line"]}
          monospace
          onChange={setCustomLines}
        />
        <ToolTextPane
          heading=".gitignore"
          value={output}
          placeholder={messages["Choose templates or add your own lines."]}
          monospace
          footer={messages["Duplicate patterns are removed, keeping the first one."]}
          action={
            <div className="flex gap-2">
              <ToolCopyButton label={messages.Copy} copiedLabel={messages.Copied} value={output} />
              <button
                type="button"
                disabled={!output}
                className={iosChipButtonClassName}
                onClick={function downloadGitignore() {
                  downloadBlob(new Blob([output], { type: "text/plain" }), ".gitignore");
                }}
              >
                {messages.Download}
              </button>
            </div>
          }
        />
      </div>
    </>
  );
}
