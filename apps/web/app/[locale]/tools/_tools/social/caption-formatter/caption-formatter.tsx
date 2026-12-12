"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { CaptionFormatterMessageKey } from "./caption-formatter-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosGroupedPane } from "../../../../../../components/ios/ios-grouped-pane";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import { CaptionPreview } from "./caption-preview";
import {
  blankLineFillers,
  defaultCaptionOptions,
  formatCaption,
  separatorStyles,
  type BlankLineFiller,
  type CaptionOptions,
  type HashtagPlacement,
  type SeparatorStyle,
} from "./format-caption";

interface CaptionFormatterProps {
  readonly messages: ToolMessages<CaptionFormatterMessageKey>;
}

const fillerLabelKeys = {
  braille: "Braille blank (⠀)",
  lrm: "Invisible mark (U+200E)",
  dot: "Dot",
  none: "Leave empty",
} as const satisfies Record<BlankLineFiller, CaptionFormatterMessageKey>;

const separatorLabelKeys = {
  none: "None",
  dots: "Dots",
  blank: "Blank lines",
} as const satisfies Record<SeparatorStyle, CaptionFormatterMessageKey>;

const bulletEmoji = ["", "•", "✅", "👉", "✨", "🔹", "▪️", "➡️", "📌"] as const;

export function CaptionFormatter({ messages }: CaptionFormatterProps): React.JSX.Element {
  const [text, setText] = useState("");
  const [options, setOptions] = useState<CaptionOptions>(defaultCaptionOptions);
  const debouncedText = useDebouncedValue(text, 120);
  const result = formatCaption(debouncedText, options);

  function update<Key extends keyof CaptionOptions>(key: Key, value: CaptionOptions[Key]) {
    setOptions({ ...options, [key]: value });
  }

  return (
    <div className="flex flex-col gap-6">
      <ToolTextPane
        heading={messages.Caption}
        value={text}
        placeholder={messages["Write or paste your caption"]}
        action={
          <button
            type="button"
            disabled={text === ""}
            className={iosChipButtonClassName}
            onClick={function clearText() {
              setText("");
            }}
          >
            {messages.Clear}
          </button>
        }
        footer={messages["Everything runs on this device. Nothing is uploaded."]}
        onChange={setText}
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <IosListSection
          className="px-0"
          header={messages["Line Breaks"]}
          footer={
            messages["Instagram and LinkedIn drop empty lines; an invisible character keeps them."]
          }
        >
          <ToolSelectRow
            label={messages["Empty Lines"]}
            value={options.blankLine}
            options={blankLineFillers.map(function toOption(value) {
              return { value, label: messages[fillerLabelKeys[value]] };
            })}
            onChange={function updateFiller(value) {
              update("blankLine", value);
            }}
          />
          <ToolSelectRow
            label={messages.Bullets}
            value={options.bulletEmoji}
            options={bulletEmoji.map(function toOption(value) {
              return { value, label: value === "" ? messages.None : value };
            })}
            onChange={function updateBullet(value) {
              update("bulletEmoji", value);
            }}
          />
          <IosSwitchRow
            label={messages["Remove Trailing Spaces"]}
            checked={options.trimLines}
            onCheckedChange={function updateTrim(checked) {
              update("trimLines", checked);
            }}
          />
        </IosListSection>
        <IosListSection
          className="px-0"
          header={messages.Hashtags}
          footer={messages["Phrases become #CamelCase tags. Instagram allows up to 30 hashtags."]}
        >
          <li className="px-4 py-2.5">
            <IosSegmentedControl
              label={messages.Placement}
              value={options.hashtagPlacement}
              options={
                [
                  { value: "keep", label: messages["Keep in Place"] },
                  { value: "end", label: messages["Move to End"] },
                  { value: "comment", label: messages["First Comment"] },
                ] satisfies { readonly value: HashtagPlacement; readonly label: string }[]
              }
              onChange={function updatePlacement(value) {
                update("hashtagPlacement", value);
              }}
            />
          </li>
          <ToolSelectRow
            label={messages.Separator}
            value={options.separator}
            options={separatorStyles.map(function toOption(value) {
              return { value, label: messages[separatorLabelKeys[value]] };
            })}
            onChange={function updateSeparator(value) {
              update("separator", value);
            }}
          />
          <IosSwitchRow
            label={messages["Remove Duplicates"]}
            checked={options.dedupeHashtags}
            onCheckedChange={function updateDedupe(checked) {
              update("dedupeHashtags", checked);
            }}
          />
          <ToolNumberRow
            label={messages.Limit}
            min={0}
            max={100}
            step={1}
            value={options.hashtagLimit}
            onChange={function updateLimit(value) {
              if (Number.isFinite(value))
                update("hashtagLimit", Math.min(100, Math.max(0, Math.round(value))));
            }}
          />
          <ToolTextInputRow
            label={messages["Add Hashtags"]}
            placeholder={messages["summer vibes, #travel"]}
            value={options.extraHashtags}
            onChange={function updateExtra(value) {
              update("extraHashtags", value);
            }}
          />
          <ToolTextInputRow
            label={messages["Never Use"]}
            value={options.bannedHashtags}
            onChange={function updateBanned(value) {
              update("bannedHashtags", value);
            }}
          />
        </IosListSection>
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="flex flex-col gap-6">
          <ToolTextPane
            heading={messages["Formatted Caption"]}
            value={result.caption}
            action={
              <ToolCopyButton
                label={messages.Copy}
                copiedLabel={messages.Copied}
                value={result.caption}
              />
            }
            footer={
              <Text
                as="span"
                aria-live="polite"
                className="text-ios-footnote text-ios-secondary-label"
              >
                {formatMessage(messages["{count} hashtags"], { count: result.hashtags.length })}
                {result.removed.length > 0
                  ? ` · ${formatMessage(messages["Removed: {tags}"], { tags: result.removed.join(" ") })}`
                  : null}
              </Text>
            }
          />
          {options.hashtagPlacement === "comment" ? (
            <ToolTextPane
              heading={messages["First Comment"]}
              size="sm"
              value={result.firstComment}
              action={
                <ToolCopyButton
                  label={messages.Copy}
                  copiedLabel={messages.Copied}
                  value={result.firstComment}
                />
              }
            />
          ) : null}
        </div>
        <IosGroupedPane heading={messages.Preview} headingId="caption-formatter-preview">
          <CaptionPreview
            caption={result.caption}
            firstComment={result.firstComment}
            username={messages.yourname}
          />
        </IosGroupedPane>
      </div>
    </div>
  );
}
