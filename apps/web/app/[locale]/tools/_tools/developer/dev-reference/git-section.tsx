import type * as React from "react";

import { Text } from "@workspace/ui/components/text";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { DevReferenceMessageKey } from "./dev-reference-messages";

import { CopyIconButton } from "../web-shared/copy-icon-button";
import { gitCommandGroups } from "./git-commands";
import { ReferenceGroup } from "./reference-group";
import { matchesQuery } from "./reference-search";

interface GitSectionProps {
  readonly messages: ToolMessages<DevReferenceMessageKey>;
  readonly query: string;
}

export function GitSection({ messages, query }: GitSectionProps) {
  return gitCommandGroups.map(function renderGroup(group): React.JSX.Element | null {
    const title = messages[group.title];
    const commands = group.commands.filter(function matchesCommand(command) {
      return matchesQuery(query, [
        group.title,
        title,
        command.command,
        command.description,
        messages[command.description],
      ]);
    });
    if (commands.length === 0) return null;
    return (
      <ReferenceGroup key={group.title} heading={title}>
        {commands.map(function renderCommand(command) {
          return (
            <li key={command.command} className="flex items-start gap-3">
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <Text
                  as="span"
                  family="mono"
                  className="text-ios-subheadline font-semibold break-all text-ios-label"
                >
                  {command.command}
                </Text>
                <Text className="text-ios-subheadline text-ios-secondary-label">
                  {messages[command.description]}
                </Text>
              </span>
              <CopyIconButton
                label={`${messages.Copy} ${command.command}`}
                copiedLabel={messages.Copied}
                value={command.command}
              />
            </li>
          );
        })}
      </ReferenceGroup>
    );
  });
}
