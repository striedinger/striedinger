"use client";
import type * as React from "react";

import { LockIcon } from "@workspace/icons/lock-icon";
import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { EncryptDirection } from "./encrypt";
import type { EncryptMessageKey } from "./encrypt-messages";

import { iosFilledButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { getEncryptionErrorKey } from "./encryption-error-key";
import { decryptText, encryptText, isEncryptedText } from "./encryption-format";

interface EncryptTextPanelProps {
  readonly direction: EncryptDirection;
  readonly messages: ToolMessages<EncryptMessageKey>;
  readonly password: string;
  readonly ready: boolean;
}

interface TextOutcome {
  readonly error?: EncryptMessageKey;
  readonly output: string;
  readonly requestKey: string;
}

export function EncryptTextPanel({
  direction,
  messages,
  password,
  ready,
}: EncryptTextPanelProps): React.JSX.Element {
  const [input, setInput] = useState("");
  const [outcome, setOutcome] = useState<TextOutcome | undefined>();
  const [isWorking, setIsWorking] = useState(false);
  const requestKey = `${direction}\u0000${password}\u0000${input}`;
  const visibleOutcome = outcome?.requestKey === requestKey ? outcome : undefined;
  const looksEncrypted = direction === "encrypt" && isEncryptedText(input);

  async function run() {
    setIsWorking(true);
    try {
      const output =
        direction === "encrypt"
          ? await encryptText(input, password)
          : await decryptText(input, password);
      setOutcome({ requestKey, output });
    } catch (error) {
      setOutcome({ requestKey, output: "", error: getEncryptionErrorKey(error) });
    } finally {
      setIsWorking(false);
    }
  }

  const output = visibleOutcome?.output ?? "";
  let buttonLabel: string =
    direction === "encrypt" ? messages["Encrypt Text"] : messages["Decrypt Text"];
  if (isWorking)
    buttonLabel = direction === "encrypt" ? messages["Encrypting…"] : messages["Decrypting…"];

  return (
    <div className="grid gap-6 lg:grid-cols-2 lg:items-start lg:gap-5">
      <div className="flex min-w-0 flex-col gap-4">
        <ToolTextPane
          heading={direction === "encrypt" ? messages.Message : messages["Encrypted text"]}
          monospace={direction === "decrypt"}
          value={input}
          onChange={setInput}
        />
        {looksEncrypted ? (
          <Text className="px-5 text-ios-footnote text-ios-orange">
            {messages["This text is already encrypted. Switch to Decrypt to open it."]}
          </Text>
        ) : null}
        <button
          type="button"
          className={iosFilledButtonClassName}
          disabled={!ready || !input || isWorking}
          onClick={function startRun() {
            void run();
          }}
        >
          <LockIcon aria-hidden="true" />
          {buttonLabel}
        </button>
      </div>
      <div className="flex min-w-0 flex-col gap-4">
        <ToolTextPane
          heading={
            direction === "encrypt" ? messages["Encrypted text"] : messages["Decrypted text"]
          }
          monospace={direction === "encrypt"}
          value={output}
          invalid={Boolean(visibleOutcome?.error)}
          action={
            <ToolCopyButton label={messages.Copy} copiedLabel={messages.Copied} value={output} />
          }
        />
        {visibleOutcome?.error ? (
          <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
            {messages[visibleOutcome.error]}
          </Text>
        ) : null}
      </div>
    </div>
  );
}
