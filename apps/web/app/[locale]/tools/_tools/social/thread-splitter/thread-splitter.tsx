"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ThreadSplitterMessageKey } from "./thread-splitter-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { getNumberFormat } from "../../../../../../lib/intl-cache";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import { occurrenceKey } from "../../../../../../lib/values";
import { measureText } from "../shared/text-length";
import {
  formatNumbering,
  numberingStyles,
  splitThread,
  stripNumbering,
  threadPlatformRules,
  threadPlatforms,
  type NumberingStyle,
  type ThreadPlatform,
} from "./split-thread";
import { ThreadPostCard } from "./thread-post-card";

interface ThreadSplitterProps {
  readonly locale: string;
  readonly messages: ToolMessages<ThreadSplitterMessageKey>;
}

export function ThreadSplitter({ locale, messages }: ThreadSplitterProps): React.JSX.Element {
  const [text, setText] = useState("");
  const [platform, setPlatform] = useState<ThreadPlatform>("x");
  const [numbering, setNumbering] = useState<NumberingStyle>("slash");
  const [position, setPosition] = useState<"start" | "end">("end");
  const [editedPosts, setEditedPosts] = useState<string[] | null>(null);
  const debouncedText = useDebouncedValue(text, 150);
  const rules = threadPlatformRules[platform];
  const numberFormat = getNumberFormat(locale, {});
  const posts = editedPosts ?? splitThread(debouncedText, { platform, numbering, position });

  function changeSettings(apply: () => void) {
    apply();
    setEditedPosts(null);
  }

  function resplit() {
    setText(
      posts
        .map(function mapStripNumbering(entryValue) {
          return stripNumbering(entryValue);
        })
        .filter(Boolean)
        .join("\n\n"),
    );
    setEditedPosts(null);
  }

  const nextKey = occurrenceKey();
  return (
    <div className="flex flex-col gap-6">
      <ToolTextPane
        heading={messages.Text}
        value={text}
        size="lg"
        placeholder={messages["Paste or write your long post. A line with --- starts a new post."]}
        action={
          <button
            type="button"
            disabled={text === ""}
            className={iosChipButtonClassName}
            onClick={function clearText() {
              changeSettings(function clear() {
                setText("");
              });
            }}
          >
            {messages.Clear}
          </button>
        }
        footer={messages["Everything runs on this device. Nothing is uploaded."]}
        onChange={function updateText(value) {
          changeSettings(function applyText() {
            setText(value);
          });
        }}
      />
      <IosListSection className="px-0">
        <li className="px-4 py-2.5">
          <IosSegmentedControl
            label={messages.Platform}
            value={platform}
            options={threadPlatforms.map(function toOption(value) {
              return { value, label: threadPlatformRules[value].name };
            })}
            onChange={function updatePlatform(value) {
              changeSettings(function applyPlatform() {
                setPlatform(value);
              });
            }}
          />
        </li>
        <ToolSelectRow
          label={messages.Numbering}
          value={numbering}
          options={numberingStyles.map(function toOption(value) {
            return {
              value,
              label: value === "none" ? messages.None : formatNumbering(value, 1, 5),
            };
          })}
          onChange={function updateNumbering(value) {
            changeSettings(function applyNumbering() {
              setNumbering(value);
            });
          }}
        />
        <ToolSelectRow
          label={messages.Position}
          value={position}
          options={[
            { value: "end", label: messages["At the End"] },
            { value: "start", label: messages["At the Start"] },
          ]}
          onChange={function updatePosition(value) {
            changeSettings(function applyPosition() {
              setPosition(value);
            });
          }}
        />
      </IosListSection>
      <section aria-label={messages.Posts} className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2 px-5">
          <Text
            as="h2"
            aria-live="polite"
            className="text-ios-subheadline font-semibold text-ios-secondary-label"
          >
            {formatMessage(messages["{count} posts"], { count: posts.length })}
          </Text>
          <span className="flex gap-2">
            {editedPosts ? (
              <button type="button" className={iosChipButtonClassName} onClick={resplit}>
                {messages["Re-split"]}
              </button>
            ) : null}
            <ToolCopyButton
              label={messages["Copy All"]}
              copiedLabel={messages.Copied}
              value={posts.join("\n\n")}
            />
          </span>
        </div>
        {editedPosts ? (
          <Text className="px-5 text-ios-footnote text-ios-secondary-label">
            {messages["Your edits are kept until you split again."]}
          </Text>
        ) : null}
        {posts.length === 0 ? (
          <Text className="px-5 text-ios-body text-ios-secondary-label">
            {messages["Write something to split it into posts."]}
          </Text>
        ) : (
          <ol className="m-0 flex list-none flex-col gap-4 p-0">
            {posts.map(function renderPost(post, index) {
              const { length } = measureText(post, rules.method);
              const over = length - rules.limit;
              return (
                <ThreadPostCard
                  key={nextKey(post)}
                  heading={formatMessage(messages["Post {index}"], { index: index + 1 })}
                  value={post}
                  isOver={over > 0}
                  overLabel={
                    over > 0
                      ? formatMessage(messages["Too long by {count}"], { count: over })
                      : null
                  }
                  counterLabel={formatMessage(messages["{length} / {limit}"], {
                    length: numberFormat.format(length),
                    limit: numberFormat.format(rules.limit),
                  })}
                  copyLabel={messages.Copy}
                  copiedLabel={messages.Copied}
                  onChange={function editPost(value) {
                    setEditedPosts(
                      posts.map(function replacePost(current, currentIndex) {
                        return currentIndex === index ? value : current;
                      }),
                    );
                  }}
                />
              );
            })}
          </ol>
        )}
      </section>
    </div>
  );
}
