"use client";
import type * as React from "react";

import { RefreshIcon } from "@workspace/icons/refresh-icon";
import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { LoremIpsumMessageKey } from "./lorem-ipsum-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { createRandomSeed, createSeededRandom } from "../shared/seeded-random";
import {
  generateLorem,
  type LoremFormat,
  type LoremUnit,
  type LoremWordSet,
} from "./generate-lorem";

interface LoremIpsumProps {
  readonly messages: ToolMessages<LoremIpsumMessageKey>;
}

const maximumCounts: Readonly<Record<LoremUnit, number>> = {
  items: 50,
  paragraphs: 20,
  sentences: 50,
  words: 500,
};

export function LoremIpsum({ messages }: LoremIpsumProps): React.JSX.Element {
  const [unit, setUnit] = useState<LoremUnit>("paragraphs");
  const [count, setCount] = useState(3);
  const [format, setFormat] = useState<LoremFormat>("plain");
  const [wordSet, setWordSet] = useState<LoremWordSet>("classic");
  const [startWithLorem, setStartWithLorem] = useState(true);
  const [seed, setSeed] = useState(1);
  const output = generateLorem(
    { count, format, startWithLorem, unit, wordSet },
    createSeededRandom(seed),
  );

  return (
    <>
      <IosSegmentedControl
        label={messages.Count}
        value={unit}
        options={[
          { label: messages.Paragraphs, value: "paragraphs" },
          { label: messages.Sentences, value: "sentences" },
          { label: messages.Words, value: "words" },
          { label: messages["List items"], value: "items" },
        ]}
        onChange={function selectUnit(nextUnit) {
          setUnit(nextUnit);
          setCount(function clampCount(current) {
            return Math.min(current, maximumCounts[nextUnit]);
          });
        }}
      />
      <IosListSection className="px-0">
        <ToolSliderRow
          label={messages.Count}
          min={1}
          max={maximumCounts[unit]}
          value={count}
          onChange={setCount}
        />
        <ToolSelectRow
          label={messages.Format}
          value={format}
          options={[
            { label: messages["Plain text"], value: "plain" },
            { label: messages.HTML, value: "html" },
            { label: messages.Markdown, value: "markdown" },
          ]}
          onChange={setFormat}
        />
        <ToolSelectRow
          label={messages["Words from"]}
          value={wordSet}
          options={[
            { label: messages["Classic passage"], value: "classic" },
            { label: messages["Random Latin"], value: "random" },
          ]}
          onChange={function selectWordSet(nextWordSet) {
            setWordSet(nextWordSet);
            if (nextWordSet === "random") setSeed(createRandomSeed());
          }}
        />
        <IosSwitchRow
          label={messages["Start with “Lorem ipsum”"]}
          checked={startWithLorem}
          onCheckedChange={setStartWithLorem}
        />
      </IosListSection>
      <ToolTextPane
        heading={messages.Output}
        value={output}
        size="lg"
        monospace={format !== "plain"}
        action={
          <div className="flex items-center gap-2">
            <button
              type="button"
              className={`${iosChipButtonClassName} gap-1.5 [&_svg]:size-4`}
              onClick={function regenerate() {
                setSeed(createRandomSeed());
              }}
            >
              <RefreshIcon aria-hidden="true" />
              {messages.Regenerate}
            </button>
            <ToolCopyButton label={messages.Copy} copiedLabel={messages.Copied} value={output} />
          </div>
        }
        footer={
          <Text className="text-ios-footnote text-ios-secondary-label">
            {messages["Everything runs on this device. Nothing is uploaded."]}
          </Text>
        }
      />
    </>
  );
}
