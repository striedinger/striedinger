"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { TextExtractorMessageKey } from "./text-extractor-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { getNumberFormat } from "../../../../../../lib/intl-cache";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import { DownloadTextButton } from "../shared/download-text-button";
import {
  extractFromText,
  extractionTypes,
  formatExtractedItems,
  type ExtractionType,
} from "./extract-text";

interface TextExtractorProps {
  readonly locale: string;
  readonly messages: ToolMessages<TextExtractorMessageKey>;
}

const typeLabelKeys = {
  url: "URLs",
  email: "Email addresses",
  hashtag: "Hashtags",
  mention: "Mentions",
  number: "Numbers",
  phone: "Phone numbers",
  ip: "IP addresses",
  date: "Dates",
} as const satisfies Record<ExtractionType, TextExtractorMessageKey>;

const maximumInputCharacters = 2_000_000;

export function TextExtractor({ locale, messages }: TextExtractorProps): React.JSX.Element {
  const [input, setInput] = useState("");
  const [selectedTypes, setSelectedTypes] = useState<ReadonlySet<ExtractionType>>(
    new Set(["url", "email"]),
  );
  const [unique, setUnique] = useState(true);
  const [sort, setSort] = useState(false);
  const [showCounts, setShowCounts] = useState(false);
  const [includeBareDomains, setIncludeBareDomains] = useState(false);
  const debouncedInput = useDebouncedValue(input, 200);
  const orderedTypes = extractionTypes.filter(function isSelected(type) {
    return selectedTypes.has(type);
  });
  const items = extractFromText(
    debouncedInput,
    orderedTypes,
    { includeBareDomains, sort, unique },
    locale,
  );
  const output = formatExtractedItems(items, showCounts);
  const numberFormat = getNumberFormat(locale, {});

  function toggleType(type: ExtractionType, enabled: boolean) {
    setSelectedTypes(function updateTypes(current) {
      const next = new Set(current);
      if (enabled) next.add(type);
      else next.delete(type);
      return next;
    });
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2 lg:gap-5">
      <div className="flex min-w-0 flex-col gap-6">
        <ToolTextPane
          heading={messages.Input}
          value={input}
          maxLength={maximumInputCharacters}
          placeholder={messages["Paste text to extract from"]}
          onChange={setInput}
        />
        <IosListSection className="px-0" header={messages.Extract}>
          {extractionTypes.map(function renderType(type) {
            return (
              <IosSwitchRow
                key={type}
                label={messages[typeLabelKeys[type]]}
                checked={selectedTypes.has(type)}
                onCheckedChange={function setTypeEnabled(enabled) {
                  toggleType(type, enabled);
                }}
              />
            );
          })}
        </IosListSection>
        <IosListSection className="px-0" header={messages.Options}>
          <IosSwitchRow
            label={messages["Remove duplicates"]}
            checked={unique}
            onCheckedChange={setUnique}
          />
          <IosSwitchRow label={messages.Sort} checked={sort} onCheckedChange={setSort} />
          <IosSwitchRow
            label={messages["Show counts"]}
            checked={showCounts}
            onCheckedChange={setShowCounts}
          />
          <IosSwitchRow
            label={messages["Include bare domains"]}
            checked={includeBareDomains}
            disabled={!selectedTypes.has("url")}
            onCheckedChange={setIncludeBareDomains}
          />
        </IosListSection>
      </div>
      <div className="flex min-w-0 flex-col gap-6">
        <ToolTextPane
          heading={messages.Output}
          value={output}
          monospace
          size="lg"
          action={
            <div className="flex items-center gap-2">
              <DownloadTextButton
                label={messages.Download}
                filename="extracted.txt"
                value={output}
              />
              <ToolCopyButton label={messages.Copy} copiedLabel={messages.Copied} value={output} />
            </div>
          }
          footer={
            <Text className="text-ios-footnote text-ios-secondary-label">
              {messages["Everything runs on this device. Nothing is uploaded."]}
            </Text>
          }
        />
        {debouncedInput && orderedTypes.length > 0 ? (
          <div aria-live="polite">
            <IosListSection className="px-0" header={messages.Results}>
              {orderedTypes.map(function renderCount(type) {
                const count = items
                  .filter(function isOfType(item: { readonly type: string }) {
                    return item.type === type;
                  })
                  .reduce(function addCount(total, item: { readonly count: number }) {
                    return total + (unique ? 1 : item.count);
                  }, 0);
                return (
                  <IosValueRow
                    key={type}
                    label={messages[typeLabelKeys[type]]}
                    value={
                      count
                        ? formatMessage(messages["{count} found"], {
                            count: numberFormat.format(count),
                          })
                        : messages["Nothing found"]
                    }
                  />
                );
              })}
            </IosListSection>
          </div>
        ) : null}
      </div>
    </div>
  );
}
