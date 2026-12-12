"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { RandomizerMessageKey } from "./randomizer-messages";

import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { CoinPanel } from "./coin-panel";
import { DicePanel } from "./dice-panel";
import { NumberPanel } from "./number-panel";
import { PickerPanel } from "./picker-panel";

interface RandomizerProps {
  readonly locale: string;
  readonly messages: ToolMessages<RandomizerMessageKey>;
}

type RandomizerMode = "number" | "dice" | "coin" | "picker";

export function Randomizer({ locale, messages }: RandomizerProps): React.JSX.Element {
  const [mode, setMode] = useState<RandomizerMode>("number");

  return (
    <div className="flex flex-col gap-6">
      <IosSegmentedControl
        label={messages.Mode}
        value={mode}
        options={[
          { value: "number", label: messages.Number },
          { value: "dice", label: messages.Dice },
          { value: "coin", label: messages.Coin },
          { value: "picker", label: messages.Picker },
        ]}
        onChange={setMode}
      />
      <div hidden={mode !== "number"}>
        <NumberPanel locale={locale} messages={messages} />
      </div>
      <div hidden={mode !== "dice"}>
        <DicePanel locale={locale} messages={messages} />
      </div>
      <div hidden={mode !== "coin"}>
        <CoinPanel locale={locale} messages={messages} />
      </div>
      <div hidden={mode !== "picker"}>
        <PickerPanel messages={messages} />
      </div>
      <Text className="px-5 text-center text-ios-footnote text-ios-secondary-label">
        {messages["Results come from your device’s secure random generator."]}
      </Text>
    </div>
  );
}
