"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { PassphraseOptions } from "./generate-password";
import type { PasswordGeneratorMessageKey } from "./password-generator-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { getNumberFormat } from "../../../../../../lib/intl-cache";
import { GeneratedValueCard } from "../shared/generated-value-card";
import { generatePassphrase, getPassphraseEntropy } from "./generate-password";
import { passphraseWords } from "./passphrase-words";
import { StrengthMeter } from "./strength-meter";

interface PassphrasePanelProps {
  readonly locale: string;
  readonly messages: ToolMessages<PasswordGeneratorMessageKey>;
}

const separators = {
  hyphen: "-",
  space: " ",
  period: ".",
  underscore: "_",
  none: "",
} as const;

type SeparatorName = keyof typeof separators;

export function PassphrasePanel({ locale, messages }: PassphrasePanelProps): React.JSX.Element {
  const [separatorName, setSeparatorName] = useState<SeparatorName>("hyphen");
  const [options, setOptions] = useState<PassphraseOptions>({
    wordCount: 5,
    separator: separators.hyphen,
    capitalize: false,
    includeNumber: false,
    includeSymbol: false,
  });
  const [passphrase, setPassphrase] = useState("");
  const entropy = getPassphraseEntropy(options, passphraseWords.length);

  function update(change: Partial<PassphraseOptions>) {
    const next = { ...options, ...change };
    setOptions(next);
    setPassphrase(generatePassphrase(next, passphraseWords));
  }

  return (
    <div className="flex flex-col gap-6">
      <GeneratedValueCard
        value={passphrase}
        placeholder={messages["Tap Generate to create one."]}
        copyLabel={messages.Copy}
        copiedLabel={messages.Copied}
        generateLabel={messages.Generate}
        regenerateLabel={messages.Regenerate}
        onGenerate={function regenerate() {
          setPassphrase(generatePassphrase(options, passphraseWords));
        }}
      >
        <StrengthMeter entropy={entropy} locale={locale} messages={messages} />
      </GeneratedValueCard>
      <IosListSection
        className="px-0"
        header={messages.Options}
        footer={formatMessage(messages["{count} words in the list"], {
          count: getNumberFormat(locale, {}).format(passphraseWords.length),
        })}
      >
        <ToolSliderRow
          label={messages.Words}
          min={3}
          max={12}
          value={options.wordCount}
          onChange={function updateWordCount(wordCount) {
            update({ wordCount });
          }}
        />
        <ToolSelectRow
          label={messages.Separator}
          value={separatorName}
          options={[
            { value: "hyphen", label: messages.Hyphen },
            { value: "space", label: messages.Space },
            { value: "period", label: messages.Period },
            { value: "underscore", label: messages.Underscore },
            { value: "none", label: messages["No separator"] },
          ]}
          onChange={function updateSeparator(name) {
            setSeparatorName(name);
            update({ separator: separators[name] });
          }}
        />
        <IosSwitchRow
          label={messages["Capitalize words"]}
          checked={options.capitalize}
          onCheckedChange={function updateCapitalize(capitalize) {
            update({ capitalize });
          }}
        />
        <IosSwitchRow
          label={messages["Add a number"]}
          checked={options.includeNumber}
          onCheckedChange={function updateNumber(includeNumber) {
            update({ includeNumber });
          }}
        />
        <IosSwitchRow
          label={messages["Add a symbol"]}
          checked={options.includeSymbol}
          onCheckedChange={function updateSymbol(includeSymbol) {
            update({ includeSymbol });
          }}
        />
      </IosListSection>
    </div>
  );
}
