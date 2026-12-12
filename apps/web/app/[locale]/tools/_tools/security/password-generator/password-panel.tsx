"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { PasswordCharacterSet, PasswordOptions } from "./generate-password";
import type { PasswordGeneratorMessageKey } from "./password-generator-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { GeneratedValueCard } from "../shared/generated-value-card";
import { generatePassword, getPasswordEntropy } from "./generate-password";
import { StrengthMeter } from "./strength-meter";

interface PasswordPanelProps {
  readonly locale: string;
  readonly messages: ToolMessages<PasswordGeneratorMessageKey>;
}

const setLabelKeys = {
  upper: "Uppercase letters (A–Z)",
  lower: "Lowercase letters (a–z)",
  digits: "Digits (0–9)",
  symbols: "Symbols (!@#…)",
} as const satisfies Record<PasswordCharacterSet, PasswordGeneratorMessageKey>;

const characterSets = ["upper", "lower", "digits", "symbols"] as const;

export function PasswordPanel({ locale, messages }: PasswordPanelProps): React.JSX.Element {
  const [options, setOptions] = useState<PasswordOptions>({
    length: 20,
    sets: new Set<PasswordCharacterSet>(characterSets),
    excludeAmbiguous: false,
    requireEach: true,
    exclude: "",
  });
  const [password, setPassword] = useState("");
  const entropy = getPasswordEntropy(options);
  const hasCharacters = entropy > 0;

  function update(change: Partial<PasswordOptions>) {
    const next = { ...options, ...change };
    setOptions(next);
    setPassword(generatePassword(next) ?? "");
  }

  return (
    <div className="flex flex-col gap-6">
      <GeneratedValueCard
        value={password}
        placeholder={messages["Tap Generate to create one."]}
        copyLabel={messages.Copy}
        copiedLabel={messages.Copied}
        generateLabel={messages.Generate}
        regenerateLabel={messages.Regenerate}
        onGenerate={function regenerate() {
          setPassword(generatePassword(options) ?? "");
        }}
      >
        {hasCharacters ? (
          <StrengthMeter entropy={entropy} locale={locale} messages={messages} />
        ) : null}
      </GeneratedValueCard>
      {hasCharacters ? null : (
        <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
          {messages["Choose at least one type of character."]}
        </Text>
      )}
      <IosListSection className="px-0" header={messages.Options}>
        <ToolSliderRow
          label={messages.Length}
          min={4}
          max={128}
          value={options.length}
          onChange={function updateLength(length) {
            update({ length });
          }}
        />
        {characterSets.map(function renderSet(set) {
          return (
            <IosSwitchRow
              key={set}
              label={messages[setLabelKeys[set]]}
              checked={options.sets.has(set)}
              onCheckedChange={function toggleSet(checked) {
                const sets = new Set(options.sets);
                if (checked) sets.add(set);
                else sets.delete(set);
                update({ sets });
              }}
            />
          );
        })}
        <IosSwitchRow
          label={messages["Avoid look-alike characters"]}
          checked={options.excludeAmbiguous}
          onCheckedChange={function updateAmbiguous(excludeAmbiguous) {
            update({ excludeAmbiguous });
          }}
        />
        <IosSwitchRow
          label={messages["Use every chosen type"]}
          checked={options.requireEach}
          onCheckedChange={function updateRequireEach(requireEach) {
            update({ requireEach });
          }}
        />
        <ToolTextInputRow
          label={messages["Exclude characters"]}
          monospace
          value={options.exclude}
          onChange={function updateExclude(exclude) {
            update({ exclude });
          }}
        />
      </IosListSection>
    </div>
  );
}
