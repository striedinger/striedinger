"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { PasswordGeneratorMessageKey } from "./password-generator-messages";

import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { PassphrasePanel } from "./passphrase-panel";
import { PasswordPanel } from "./password-panel";
import { PinPanel } from "./pin-panel";
import { StrengthCheckPanel } from "./strength-check-panel";

interface PasswordGeneratorProps {
  readonly locale: string;
  readonly messages: ToolMessages<PasswordGeneratorMessageKey>;
}

type PasswordMode = "password" | "passphrase" | "pin" | "check";

export function PasswordGenerator({ locale, messages }: PasswordGeneratorProps): React.JSX.Element {
  const [mode, setMode] = useState<PasswordMode>("password");

  return (
    <div className="flex flex-col gap-6">
      <IosSegmentedControl
        label={messages.Mode}
        value={mode}
        options={[
          { value: "password", label: messages.Password },
          { value: "passphrase", label: messages.Passphrase },
          { value: "pin", label: messages.PIN },
          { value: "check", label: messages.Check },
        ]}
        onChange={setMode}
      />
      <div hidden={mode !== "password"}>
        <PasswordPanel locale={locale} messages={messages} />
      </div>
      <div hidden={mode !== "passphrase"}>
        <PassphrasePanel locale={locale} messages={messages} />
      </div>
      <div hidden={mode !== "pin"}>
        <PinPanel locale={locale} messages={messages} />
      </div>
      <div hidden={mode !== "check"}>
        <StrengthCheckPanel locale={locale} messages={messages} />
      </div>
    </div>
  );
}
