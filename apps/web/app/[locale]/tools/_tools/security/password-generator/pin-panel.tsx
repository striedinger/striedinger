"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { PasswordGeneratorMessageKey } from "./password-generator-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { GeneratedValueCard } from "../shared/generated-value-card";
import { generatePin } from "./generate-password";
import { StrengthMeter } from "./strength-meter";

interface PinPanelProps {
  readonly locale: string;
  readonly messages: ToolMessages<PasswordGeneratorMessageKey>;
}

export function PinPanel({ locale, messages }: PinPanelProps): React.JSX.Element {
  const [length, setLength] = useState(6);
  const [avoidWeak, setAvoidWeak] = useState(true);
  const [pin, setPin] = useState("");

  return (
    <div className="flex flex-col gap-6">
      <GeneratedValueCard
        value={pin}
        placeholder={messages["Tap Generate to create one."]}
        copyLabel={messages.Copy}
        copiedLabel={messages.Copied}
        generateLabel={messages.Generate}
        regenerateLabel={messages.Regenerate}
        onGenerate={function regenerate() {
          setPin(generatePin(length, avoidWeak));
        }}
      >
        <StrengthMeter entropy={length * Math.log2(10)} locale={locale} messages={messages} />
      </GeneratedValueCard>
      <IosListSection
        className="px-0"
        header={messages.Options}
        footer={avoidWeak ? messages["Easy PINs such as 1234, 0000, and years are skipped."] : null}
      >
        <ToolSliderRow
          label={messages.Length}
          min={4}
          max={12}
          value={length}
          onChange={function updateLength(nextLength) {
            setLength(nextLength);
            setPin(generatePin(nextLength, avoidWeak));
          }}
        />
        <IosSwitchRow
          label={messages["Avoid easy PINs"]}
          checked={avoidWeak}
          onCheckedChange={function updateAvoidWeak(nextAvoidWeak) {
            setAvoidWeak(nextAvoidWeak);
            setPin(generatePin(length, nextAvoidWeak));
          }}
        />
      </IosListSection>
    </div>
  );
}
