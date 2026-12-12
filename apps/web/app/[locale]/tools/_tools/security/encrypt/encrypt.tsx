"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { EncryptMessageKey } from "./encrypt-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { EncryptFilePanel } from "./encrypt-file-panel";
import { EncryptTextPanel } from "./encrypt-text-panel";

interface EncryptProps {
  readonly locale: string;
  readonly messages: ToolMessages<EncryptMessageKey>;
}

export type EncryptDirection = "encrypt" | "decrypt";

type EncryptSource = "text" | "file";

export function Encrypt({ locale, messages }: EncryptProps): React.JSX.Element {
  const [source, setSource] = useState<EncryptSource>("text");
  const [direction, setDirection] = useState<EncryptDirection>("encrypt");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const mismatch = direction === "encrypt" && confirmation !== "" && confirmation !== password;
  const ready = password !== "" && (direction === "decrypt" || confirmation === password);

  let passwordFooter: string =
    messages["Use a long passphrase. Anyone who guesses it can read the data."];
  if (mismatch) passwordFooter = messages["The passwords don’t match."];
  else if (direction === "encrypt" && password) {
    passwordFooter = messages["If you forget the password, the data can’t be recovered."];
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-3 sm:grid-cols-2">
        <IosSegmentedControl
          label={messages.Mode}
          value={direction}
          options={[
            { value: "encrypt", label: messages.Encrypt },
            { value: "decrypt", label: messages.Decrypt },
          ]}
          onChange={setDirection}
        />
        <IosSegmentedControl
          label={`${messages.Text} / ${messages.File}`}
          value={source}
          options={[
            { value: "text", label: messages.Text },
            { value: "file", label: messages.File },
          ]}
          onChange={setSource}
        />
      </div>
      <IosListSection
        className="px-0"
        footer={
          <Text
            as="span"
            role={mismatch ? "alert" : undefined}
            className={mismatch ? "text-ios-red" : undefined}
          >
            {passwordFooter}
          </Text>
        }
      >
        <ToolTextInputRow
          label={messages.Password}
          type="password"
          value={password}
          onChange={setPassword}
        />
        {direction === "encrypt" ? (
          <ToolTextInputRow
            label={messages["Confirm password"]}
            type="password"
            value={confirmation}
            onChange={setConfirmation}
          />
        ) : null}
      </IosListSection>
      {source === "text" ? (
        <EncryptTextPanel
          direction={direction}
          password={password}
          ready={ready}
          messages={messages}
        />
      ) : (
        <EncryptFilePanel
          direction={direction}
          password={password}
          ready={ready}
          locale={locale}
          messages={messages}
        />
      )}
      <Text className="px-5 text-center text-ios-footnote text-ios-secondary-label">
        {
          messages[
            "AES-256-GCM with a key derived by PBKDF2-SHA256 over 600,000 iterations. Everything runs on this device."
          ]
        }
      </Text>
    </div>
  );
}
