"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { RandomizerMessageKey } from "./randomizer-messages";

import { iosFilledButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { shuffle, splitIntoGroups } from "./secure-random";

interface PickerPanelProps {
  readonly messages: ToolMessages<RandomizerMessageKey>;
}

type PickerMode = "pick" | "shuffle" | "teams";

interface PickerGroup {
  readonly id: string;
  readonly items: readonly string[];
  readonly title: string;
}

function readItems(text: string) {
  return text
    .split("\n")
    .map(function trimLine(line) {
      return line.trim();
    })
    .filter(Boolean);
}

function clampCount(value: number, maximum: number) {
  if (!Number.isFinite(value)) return 1;
  return Math.min(Math.max(1, maximum), Math.max(1, Math.trunc(value)));
}

export function PickerPanel({ messages }: PickerPanelProps): React.JSX.Element {
  const [text, setText] = useState("");
  const [mode, setMode] = useState<PickerMode>("pick");
  const [pickCount, setPickCount] = useState(1);
  const [teamCount, setTeamCount] = useState(2);
  const [removePicked, setRemovePicked] = useState(false);
  const [groups, setGroups] = useState<PickerGroup[]>([]);
  const items = readItems(text);
  const minimumItems = mode === "pick" ? 1 : 2;
  const canRun = items.length >= minimumItems;

  function run() {
    if (!canRun) return;
    if (mode === "pick") {
      const picked = shuffle(items).slice(0, clampCount(pickCount, items.length));
      setGroups([{ id: crypto.randomUUID(), title: messages.Pick, items: picked }]);
      if (removePicked) {
        const remaining = [...items];
        for (const item of picked) remaining.splice(remaining.indexOf(item), 1);
        setText(remaining.join("\n"));
      }
    } else if (mode === "shuffle") {
      setGroups([{ id: crypto.randomUUID(), title: messages.Shuffle, items: shuffle(items) }]);
    } else {
      setGroups(
        splitIntoGroups(items, clampCount(teamCount, items.length)).map(function createTeam(
          team: readonly string[],
          index,
        ) {
          return {
            id: crypto.randomUUID(),
            title: formatMessage(messages["Team {number}"], { number: index + 1 }),
            items: team,
          };
        }),
      );
    }
  }

  const copyValue = groups
    .map(function formatGroup(group) {
      return groups.length > 1
        ? `${group.title}\n${group.items.join("\n")}`
        : group.items.join("\n");
    })
    .join("\n\n");

  return (
    <div className="flex flex-col gap-6">
      <ToolTextPane
        heading={messages.Items}
        placeholder={messages["One item per line"]}
        size="sm"
        value={text}
        onChange={setText}
      />
      <IosSegmentedControl
        label={messages.Mode}
        value={mode}
        options={[
          { value: "pick", label: messages.Pick },
          { value: "shuffle", label: messages.Shuffle },
          { value: "teams", label: messages.Teams },
        ]}
        onChange={setMode}
      />
      {mode === "shuffle" ? null : (
        <IosListSection className="px-0">
          {mode === "pick" ? (
            <>
              <ToolNumberRow
                label={messages["How many"]}
                min={1}
                step={1}
                value={pickCount}
                onChange={setPickCount}
              />
              <IosSwitchRow
                label={messages["Remove picked items from the list"]}
                checked={removePicked}
                onCheckedChange={setRemovePicked}
              />
            </>
          ) : (
            <ToolNumberRow
              label={messages["Number of teams"]}
              min={2}
              step={1}
              value={teamCount}
              onChange={setTeamCount}
            />
          )}
        </IosListSection>
      )}
      {canRun ? null : (
        <Text className="px-5 text-ios-footnote text-ios-secondary-label">
          {mode === "pick"
            ? messages["Add at least one item."]
            : messages["Add at least two items to shuffle or make teams."]}
        </Text>
      )}
      <button type="button" className={iosFilledButtonClassName} disabled={!canRun} onClick={run}>
        {messages.Generate}
      </button>
      {groups.length > 0 ? (
        <div aria-live="polite" className="flex flex-col gap-4">
          {groups.map(function renderGroup(group) {
            return (
              <IosListSection key={group.id} className="px-0" header={group.title}>
                {group.items.map(function renderItem(item, index) {
                  return (
                    <li
                      key={`${group.id}-${item}-${String(index)}`}
                      className="flex min-h-11 items-center gap-3 px-4 py-2 not-last:border-b not-last:border-ios-separator"
                    >
                      <Text
                        as="span"
                        className="w-6 text-ios-footnote text-ios-tertiary-label tabular-nums"
                      >
                        {index + 1}
                      </Text>
                      <Text
                        as="span"
                        className="min-w-0 flex-1 text-ios-body wrap-anywhere text-ios-label"
                      >
                        {item}
                      </Text>
                    </li>
                  );
                })}
              </IosListSection>
            );
          })}
          <ToolCopyButton label={messages.Copy} copiedLabel={messages.Copied} value={copyValue} />
        </div>
      ) : null}
    </div>
  );
}
