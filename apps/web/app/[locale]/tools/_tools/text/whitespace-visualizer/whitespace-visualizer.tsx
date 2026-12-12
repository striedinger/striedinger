"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { WhitespaceVisualizerMessageKey } from "./whitespace-visualizer-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosGroupedPane } from "../../../../../../components/ios/ios-grouped-pane";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { getNumberFormat } from "../../../../../../lib/intl-cache";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import { DownloadTextButton } from "../shared/download-text-button";
import {
  convertLeadingSpacesToTabs,
  convertTabsToSpaces,
  countLineEndings,
  findInvisibleCharacters,
  formatCodePoint,
  hasMixedIndentation,
  normalizeLineEndings,
  normalizeSpaces,
  removeInvisibleCharacters,
  tokenizeWhitespace,
  trimTrailingWhitespace,
} from "./inspect-whitespace";
import { WhitespaceView } from "./whitespace-view";

interface WhitespaceVisualizerProps {
  readonly locale: string;
  readonly messages: ToolMessages<WhitespaceVisualizerMessageKey>;
}

type TabWidth = "2" | "4" | "8";

const maximumPreviewCharacters = 200_000;
const maximumListedCharacters = 300;
const maximumInputCharacters = 2_000_000;

export function WhitespaceVisualizer({
  locale,
  messages,
}: WhitespaceVisualizerProps): React.JSX.Element {
  const [text, setText] = useState("");
  const [tabWidth, setTabWidth] = useState<TabWidth>("4");
  const debouncedText = useDebouncedValue(text, 150);
  const tokens = tokenizeWhitespace(debouncedText.slice(0, maximumPreviewCharacters));
  const invisibleCharacters = findInvisibleCharacters(debouncedText);
  const lineEndings = countLineEndings(debouncedText);
  const endingKinds = (
    [
      ["LF", lineEndings.lf],
      ["CRLF", lineEndings.crlf],
      ["CR", lineEndings.cr],
    ] as const
  )
    .filter(function isUsed([, count]) {
      return count > 0;
    })
    .map(function getName([name]) {
      return name;
    });
  const trailingLines = debouncedText
    .split(/\r\n|\r|\n/u)
    .filter(function hasTrailingWhitespace(line) {
      return /[ \t\u00A0]$/u.test(line);
    }).length;
  const integer = getNumberFormat(locale, {});
  const width = Number(tabWidth);

  const actions: readonly {
    readonly label: WhitespaceVisualizerMessageKey;
    readonly transform: (value: string) => string;
  }[] = [
    { label: "Remove invisible characters", transform: removeInvisibleCharacters },
    { label: "No-break spaces to spaces", transform: normalizeSpaces },
    { label: "Trim trailing whitespace", transform: trimTrailingWhitespace },
    {
      label: "Tabs to spaces",
      transform(value) {
        return convertTabsToSpaces(value, width);
      },
    },
    {
      label: "Leading spaces to tabs",
      transform(value) {
        return convertLeadingSpacesToTabs(value, width);
      },
    },
    {
      label: "Use LF line endings",
      transform(value) {
        return normalizeLineEndings(value, "\n");
      },
    },
    {
      label: "Use CRLF line endings",
      transform(value) {
        return normalizeLineEndings(value, "\r\n");
      },
    },
  ];

  return (
    <>
      <ToolTextPane
        heading={messages.Text}
        value={text}
        monospace
        maxLength={maximumInputCharacters}
        placeholder={messages["Paste text to reveal its whitespace"]}
        onChange={setText}
        footer={
          <Text className="text-ios-footnote text-ios-secondary-label">
            {
              messages[
                "Pasted text uses LF line endings; open a file to inspect its original line endings."
              ]
            }
          </Text>
        }
        action={
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              className={iosChipButtonClassName}
              disabled={!text}
              onClick={function clearText() {
                setText("");
              }}
            >
              {messages.Clear}
            </button>
            <ToolFileButton
              label={messages["Open File"]}
              accept="text/*,.txt,.md,.csv,.json,.js,.ts,.py,.yml,.yaml,.xml,.html,.css"
              onFiles={function openFile([file]) {
                if (!file || file.size > maximumInputCharacters * 4) return;
                void file.text().then(setText);
              }}
            />
            <DownloadTextButton label={messages.Download} filename="text.txt" value={text} />
            <ToolCopyButton label={messages.Copy} copiedLabel={messages.Copied} value={text} />
          </div>
        }
      />
      <IosGroupedPane
        heading={messages.Preview}
        headingId="whitespace-preview-heading"
        footer={
          <Text className="text-ios-footnote text-ios-secondary-label">
            {
              messages[
                "· space  → tab  ° no-break space  ¶ line feed  ␍ carriage return. Trailing whitespace is highlighted in red."
              ]
            }
          </Text>
        }
      >
        <WhitespaceView label={messages.Preview} tokens={tokens} />
      </IosGroupedPane>
      <div aria-live="polite">
        <IosListSection className="px-0" header={messages.Summary}>
          <IosValueRow
            label={messages["Line endings"]}
            value={
              endingKinds.length > 1
                ? `${messages["Mixed line endings"]} (${endingKinds.join(", ")})`
                : (endingKinds[0] ?? "—")
            }
            status={endingKinds.length > 1 ? "warning" : undefined}
          />
          <IosValueRow
            label={messages.Indentation}
            value={
              hasMixedIndentation(debouncedText)
                ? messages["Mixed tabs and spaces"]
                : messages.Consistent
            }
            status={hasMixedIndentation(debouncedText) ? "warning" : undefined}
          />
          <IosValueRow
            label={messages["Invisible characters"]}
            value={integer.format(invisibleCharacters.length)}
            status={
              invisibleCharacters.some(function isHidden(character) {
                return character.codePoint !== 0x09 && character.codePoint !== 0x0d;
              })
                ? "warning"
                : undefined
            }
          />
          <IosValueRow
            label={messages["Lines with trailing whitespace"]}
            value={integer.format(trailingLines)}
          />
        </IosListSection>
      </div>
      <IosListSection className="px-0" header={messages.Actions}>
        <ToolSelectRow
          label={messages["Tab width"]}
          value={tabWidth}
          options={[
            { label: "2", value: "2" },
            { label: "4", value: "4" },
            { label: "8", value: "8" },
          ]}
          onChange={setTabWidth}
        />
        <li className="flex flex-wrap gap-2 px-4 py-3">
          {actions.map(function renderAction(action) {
            return (
              <button
                key={action.label}
                type="button"
                className={iosChipButtonClassName}
                disabled={!text}
                onClick={function applyAction() {
                  setText(action.transform(text));
                }}
              >
                {messages[action.label]}
              </button>
            );
          })}
        </li>
      </IosListSection>
      {invisibleCharacters.length > 0 ? (
        <IosListSection
          className="px-0"
          header={messages["Invisible characters"]}
          footer={
            invisibleCharacters.length > maximumListedCharacters
              ? formatMessage(messages["Showing the first {count}."], {
                  count: integer.format(maximumListedCharacters),
                })
              : messages["Everything runs on this device. Nothing is uploaded."]
          }
        >
          {invisibleCharacters
            .slice(0, maximumListedCharacters)
            .map(function renderCharacter(character) {
              return (
                <IosValueRow
                  key={character.index}
                  label={`${messages[character.name]} · ${formatCodePoint(character.codePoint)}`}
                  value={formatMessage(messages["Line {line}, column {column}"], {
                    column: integer.format(character.column),
                    line: integer.format(character.line),
                  })}
                />
              );
            })}
        </IosListSection>
      ) : null}
    </>
  );
}
