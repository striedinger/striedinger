"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { PasswordGeneratorMessageKey } from "./password-generator-messages";
import type { PasswordWarning } from "./password-strength";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { analyzePassword } from "./password-strength";
import { StrengthMeter } from "./strength-meter";

interface StrengthCheckPanelProps {
  readonly locale: string;
  readonly messages: ToolMessages<PasswordGeneratorMessageKey>;
}

const warningKeys = {
  common: "This is one of the most common passwords.",
  dictionaryWord: "It contains a common word.",
  keyboard: "It contains a keyboard pattern.",
  repeat: "It repeats characters.",
  sequence: "It contains a sequence such as abc or 123.",
  year: "It contains a year.",
  short: "It’s shorter than 12 characters.",
  singleClass: "It uses only one type of character.",
} as const satisfies Record<PasswordWarning, PasswordGeneratorMessageKey>;

export function StrengthCheckPanel({
  locale,
  messages,
}: StrengthCheckPanelProps): React.JSX.Element {
  const [password, setPassword] = useState("");
  const analysis = password ? analyzePassword(password) : undefined;

  return (
    <div className="flex flex-col gap-6">
      <IosListSection
        className="px-0"
        footer={messages["Your password is checked on this device and never sent anywhere."]}
      >
        <ToolTextInputRow
          label={messages["Password to check"]}
          type="password"
          value={password}
          onChange={setPassword}
        />
      </IosListSection>
      {analysis ? (
        <div className="flex flex-col gap-4 rounded-ios-xl bg-ios-grouped-cell p-5">
          <StrengthMeter entropy={analysis.entropy} locale={locale} messages={messages} />
          {analysis.warnings.length > 0 ? (
            <ul className="flex list-disc flex-col gap-1 pl-5 text-ios-footnote text-ios-orange">
              {analysis.warnings.map(function renderWarning(warning) {
                return <li key={warning}>{messages[warningKeys[warning]]}</li>;
              })}
            </ul>
          ) : null}
          <Text className="text-ios-caption1 text-ios-tertiary-label">
            {messages["Estimated for a fast offline attack at 10 billion guesses per second."]}
          </Text>
        </div>
      ) : (
        <Text className="px-5 text-center text-ios-footnote text-ios-secondary-label">
          {messages["Type a password to check its strength."]}
        </Text>
      )}
    </div>
  );
}
