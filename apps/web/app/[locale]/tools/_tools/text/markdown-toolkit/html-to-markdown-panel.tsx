"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useEffect, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type * as ConvertHtmlToMarkdownModule from "./convert-html-to-markdown";
import type { HtmlToMarkdownOptions } from "./convert-html-to-markdown";
import type { MarkdownToolkitMessageKey } from "./markdown-toolkit-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { consumeResult } from "../../../../../../lib/consume-result";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";

interface HtmlToMarkdownPanelProps {
  readonly messages: ToolMessages<MarkdownToolkitMessageKey>;
  readonly onUseMarkdown: (markdown: string) => void;
}

type ConversionState =
  | { readonly input: string; readonly markdown: string }
  | { readonly error: true; readonly input: string };

const maximumInputCharacters = 1_000_000;

export function HtmlToMarkdownPanel({
  messages,
  onUseMarkdown,
}: HtmlToMarkdownPanelProps): React.JSX.Element {
  const [html, setHtml] = useState("");
  const [options, setOptions] = useState<HtmlToMarkdownOptions>({
    bullet: "-",
    gfmTables: true,
    headingStyle: "atx",
  });
  const [conversion, setConversion] = useState<ConversionState | undefined>();
  const debouncedHtml = useDebouncedValue(html, 300);

  useEffect(
    function convertAfterTyping(): (() => void) | undefined {
      if (!debouncedHtml.trim()) return undefined;
      let isCurrent = true;
      void consumeResult(
        import("./convert-html-to-markdown").then(function convert<
          InputProps extends typeof ConvertHtmlToMarkdownModule,
        >({ convertHtmlToMarkdown }: Readonly<InputProps>) {
          return convertHtmlToMarkdown(debouncedHtml, options);
        }),
        function showMarkdown(markdown) {
          if (isCurrent) setConversion({ input: debouncedHtml, markdown });
        },
        function showError() {
          if (isCurrent) setConversion({ error: true, input: debouncedHtml });
        },
      );
      return function cancelConversion() {
        isCurrent = false;
      };
    },
    [debouncedHtml, options],
  );

  const isEmpty = !debouncedHtml.trim();
  const markdown = !isEmpty && conversion && "markdown" in conversion ? conversion.markdown : "";
  const hasError = !isEmpty && conversion !== undefined && "error" in conversion;

  function updateOptions(changes: Partial<HtmlToMarkdownOptions>) {
    setOptions(function update(current) {
      return { ...current, ...changes };
    });
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2 lg:gap-5">
      <div className="flex min-w-0 flex-col gap-6">
        <ToolTextPane
          heading={messages.HTML}
          value={html}
          monospace
          maxLength={maximumInputCharacters}
          placeholder={messages["Paste HTML to convert"]}
          onChange={setHtml}
        />
        <IosListSection
          className="px-0"
          header={messages.Options}
          footer={
            messages[
              "HTML is sanitized before converting, so scripts and event handlers are dropped."
            ]
          }
        >
          <IosSwitchRow
            label={messages["GitHub tables"]}
            checked={options.gfmTables}
            onCheckedChange={function setGfmTables(gfmTables) {
              updateOptions({ gfmTables });
            }}
          />
          <ToolSelectRow
            label={messages["Heading style"]}
            value={options.headingStyle}
            options={[
              { label: "# ATX", value: "atx" },
              { label: "Setext ===", value: "setext" },
            ]}
            onChange={function setHeadingStyle(headingStyle) {
              updateOptions({ headingStyle });
            }}
          />
          <ToolSelectRow
            label={messages.Bullet}
            value={options.bullet}
            options={[
              { label: "-", value: "-" },
              { label: "*", value: "*" },
              { label: "+", value: "+" },
            ]}
            onChange={function setBullet(bullet) {
              updateOptions({ bullet });
            }}
          />
        </IosListSection>
      </div>
      <ToolTextPane
        heading={messages.Markdown}
        value={markdown}
        monospace
        size="lg"
        invalid={hasError}
        action={
          <div className="flex items-center gap-2">
            <button
              type="button"
              className={iosChipButtonClassName}
              disabled={!markdown}
              onClick={function useMarkdown() {
                onUseMarkdown(markdown);
              }}
            >
              {messages["Use as Input"]}
            </button>
            <ToolCopyButton label={messages.Copy} copiedLabel={messages.Copied} value={markdown} />
          </div>
        }
        footer={
          <Text
            aria-live="polite"
            className={
              hasError
                ? "text-ios-footnote text-ios-red"
                : "text-ios-footnote text-ios-secondary-label"
            }
          >
            {hasError
              ? messages["Something went wrong. Try again."]
              : messages["Everything runs on this device. Nothing is uploaded."]}
          </Text>
        }
      />
    </div>
  );
}
